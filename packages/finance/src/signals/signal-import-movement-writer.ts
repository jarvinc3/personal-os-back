import { Injectable, Logger } from '@nestjs/common';
import type { RoutedSignal } from '@personal-os/contracts';
import { buildFinancialImportNotes } from '../ledger/application/build-import-notes';
import {
  ImportFinancialTransactionUseCase,
  type ImportTransferInput,
} from '../ledger/application/import-financial-transaction.use-case';
import { LedgerQueryService } from '../ledger/application/ledger-query.service';
import {
  PartialReversalAlreadyAppliedError,
  PartialReversalAlreadyReversedError,
  PartialReversalExceedsOriginalError,
  PartialReversalNotApplicableError,
} from '../ledger/application/partial-reversal.errors';
import { REVERSAL_REVIEW_REASON } from '../ledger/application/resolve-reversal-target';
import {
  MerchantsService,
  type ResolvedMerchant,
} from '../merchants/application/merchants.service';
import {
  buildConsumeResult,
  type ImportDraft,
  type SignalConsumeResult,
} from './signal-import-plan';
import { SignalImportStore } from './signal-import-store';

/**
 * `DONE` ya tiene resultado; `WRITTEN` deja el movimiento creado y quien llama
 * completa el reintento de reversos y el emparejamiento de la pata.
 */
export type MovementWriteOutcome =
  | { kind: 'DONE'; consumeResult: SignalConsumeResult }
  | { kind: 'WRITTEN'; transactionId: string };

/** Writes the movement of an import plan and records its final state. */
@Injectable()
export class SignalImportMovementWriter {
  private readonly logger = new Logger(SignalImportMovementWriter.name);

  constructor(
    private readonly store: SignalImportStore,
    private readonly importTransaction: ImportFinancialTransactionUseCase,
    private readonly ledger: LedgerQueryService,
    private readonly merchants: MerchantsService,
  ) {}

  /**
   * Escribe el movimiento y deja el import en `IMPORTED`: la clave única de la
   * referencia decide el duplicado cuando dos corridas compiten.
   */
  async applyImport(
    signal: RoutedSignal,
    draft: ImportDraft,
  ): Promise<MovementWriteOutcome> {
    try {
      const prepared = await this.prepareDraft(signal, draft);
      const written = await this.writeMovement(signal, prepared);
      if (written.kind === 'DONE') {
        return written;
      }
      await this.store.persist({
        signal,
        status: 'IMPORTED',
        transactionId: written.transactionId,
      });
      return written;
    } catch (error) {
      const partialReversalOutcome = await this.partialReversalFailureOutcome({
        signal,
        error,
      });
      if (partialReversalOutcome) {
        return { kind: 'DONE', consumeResult: partialReversalOutcome };
      }
      const code = (error as { code?: string }).code;
      if (code === 'P2002') {
        const duplicateWrite = await this.duplicateOnUniqueViolation({
          signal,
          draft,
        });
        if (duplicateWrite) {
          return duplicateWrite;
        }
      }
      throw error;
    }
  }

  async applyTransfer(
    signal: RoutedSignal,
    transfer: ImportTransferInput,
  ): Promise<SignalConsumeResult> {
    const outcome = await this.importTransaction.executeImportedTransfer(
      signal.userId,
      transfer,
    );
    if (outcome.kind === 'review') {
      return this.store.persistReview({
        signal,
        reason: outcome.reason,
        evidence: {
          externalReference: transfer.externalReference,
          candidateTransactionIds: outcome.candidateTransactionIds,
        },
      });
    }
    if (outcome.kind === 'duplicate') {
      await this.store.persist({
        signal,
        status: 'DUPLICATE',
        transactionId: null,
        duplicateOfTransactionId: outcome.sourceTransactionId,
      });
      return buildConsumeResult('ALREADY_APPLIED', outcome.sourceTransactionId);
    }
    if (outcome.kind === 'not_written') {
      return this.store.persistReview({
        signal,
        reason: 'TRANSFER_NOT_IMPORTED',
      });
    }
    await this.store.persist({
      signal,
      status: 'IMPORTED',
      transactionId: outcome.sourceTransactionId,
    });
    return buildConsumeResult('APPLIED', outcome.sourceTransactionId);
  }

  /**
   * Resuelve o crea el comercio antes de guardar el primer movimiento: la
   * categoría que el comercio recibe al nacer también queda en esa transacción.
   */
  private async prepareDraft(
    signal: RoutedSignal,
    draft: ImportDraft,
  ): Promise<ImportDraft> {
    const input = draft.input;
    if (draft.cashAccountId || !input.merchant || input.merchantIsPlaceholder) {
      return draft;
    }
    const resolved = await this.resolveMerchant(signal, draft);
    const categoryId = this.finalCategoryId({ draft, resolved });
    const notes = this.notesForDraft({ draft, resolved, categoryId });
    return {
      ...draft,
      input: {
        ...input,
        merchantId: resolved?.id ?? null,
        categoryId,
        notes,
      },
    };
  }

  private async resolveMerchant(
    signal: RoutedSignal,
    draft: ImportDraft,
  ): Promise<ResolvedMerchant | null> {
    const input = draft.input;
    try {
      return await this.merchants.resolve({
        userId: signal.userId,
        rawName: input.merchant,
        categoryId: input.categoryId ?? null,
        transactionType: input.type,
        context: draft.merchantContext ?? null,
        enrich: !draft.transfer,
        sourceEmailMessageId: signal.sourceId,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.name : 'UNKNOWN_ERROR';
      this.logger.warn(
        `Import ${signal.signalId} kept moving without merchant (${reason})`,
      );
      return null;
    }
  }

  private notesForDraft({
    draft,
    resolved,
    categoryId,
  }: {
    draft: ImportDraft;
    resolved: ResolvedMerchant | null;
    categoryId: string | null;
  }): string | null {
    const plannedCategoryId = draft.input.categoryId ?? null;
    if (categoryId === plannedCategoryId) {
      return draft.input.notes ?? null;
    }
    return buildFinancialImportNotes({
      llmNotes: null,
      categoryId,
      categorySource: resolved?.categoryId ? 'merchant' : null,
      categoryNameHint: draft.categoryHint ?? null,
      status: draft.input.status,
      skipUncategorizedWarning: draft.transfer || Boolean(draft.cashAccountId),
    });
  }

  private finalCategoryId({
    draft,
    resolved,
  }: {
    draft: ImportDraft;
    resolved: ResolvedMerchant | null;
  }): string | null {
    if (draft.transfer) {
      return null;
    }
    if (draft.input.linkedTransactionId) {
      return draft.input.categoryId ?? null;
    }
    return resolved?.categoryId ?? draft.input.categoryId ?? null;
  }

  private async writeMovement(
    signal: RoutedSignal,
    draft: ImportDraft,
  ): Promise<MovementWriteOutcome> {
    if (draft.cashAccountId) {
      const withdrawal = await this.importTransaction.executeAtmWithdrawal(
        signal.userId,
        { ...draft.input, cashAccountId: draft.cashAccountId },
      );
      if (!withdrawal?.debit?.id) {
        return {
          kind: 'DONE',
          consumeResult: await this.store.persistReview({
            signal,
            reason: 'ATM_WITHDRAWAL_NOT_IMPORTED',
          }),
        };
      }
      return { kind: 'WRITTEN', transactionId: withdrawal.debit.id };
    }
    const created = draft.transfer
      ? await this.importTransaction.executeUnpairedTransfer(
          signal.userId,
          draft.input,
        )
      : await this.importTransaction.execute(signal.userId, draft.input);
    return { kind: 'WRITTEN', transactionId: created.id };
  }

  private async duplicateOnUniqueViolation({
    signal,
    draft,
  }: {
    signal: RoutedSignal;
    draft: ImportDraft;
  }): Promise<MovementWriteOutcome | null> {
    const priorTransaction = await this.ledger.findTransactionByImportReference(
      signal.signalId,
      signal.userId,
    );
    if (priorTransaction) {
      await this.store.persist({
        signal,
        status: 'IMPORTED',
        transactionId: priorTransaction.id,
      });
      return {
        kind: 'DONE',
        consumeResult: buildConsumeResult(
          'ALREADY_APPLIED',
          priorTransaction.id,
        ),
      };
    }
    if (!draft.input.externalReference) {
      return null;
    }
    const existing = await this.ledger.findTransactionByExternalReference(
      signal.userId,
      draft.input.externalReference,
    );
    if (!existing) {
      return null;
    }
    await this.store.persist({
      signal,
      status: 'DUPLICATE',
      transactionId: null,
      duplicateOfTransactionId: existing.id,
    });
    return {
      kind: 'DONE',
      consumeResult: buildConsumeResult('ALREADY_APPLIED', existing.id),
    };
  }

  private async partialReversalFailureOutcome({
    signal,
    error,
  }: {
    signal: RoutedSignal;
    error: unknown;
  }): Promise<SignalConsumeResult | null> {
    if (error instanceof PartialReversalAlreadyAppliedError) {
      await this.store.persist({
        signal,
        status: 'DUPLICATE',
        transactionId: null,
        duplicateOfTransactionId: error.transactionId,
      });
      return buildConsumeResult('ALREADY_APPLIED', error.transactionId);
    }
    if (error instanceof PartialReversalAlreadyReversedError) {
      await this.store.persist({
        signal,
        status: 'REVERSED',
        transactionId: error.originalId,
      });
      return buildConsumeResult('ALREADY_APPLIED', error.originalId);
    }
    if (error instanceof PartialReversalExceedsOriginalError) {
      return this.store.persistReview({
        signal,
        reason: REVERSAL_REVIEW_REASON.EXCEEDS_ORIGINAL,
        evidence: { candidateTransactionIds: [error.originalId] },
      });
    }
    if (error instanceof PartialReversalNotApplicableError) {
      return this.store.persistReview({
        signal,
        reason: error.reason,
        evidence: { candidateTransactionIds: [error.originalId] },
      });
    }
    return null;
  }
}
