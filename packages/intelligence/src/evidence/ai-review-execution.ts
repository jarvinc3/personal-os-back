import {
  maskEmailPii,
  type AiActionPreview,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { runIntelligenceAction } from '../capabilities/ai-capability-errors';
import { toJsonObject } from '../capabilities/ai-capability-json';
import {
  IRREVERSIBLE_WARNING,
  intelligencePreview,
  previewCount,
} from '../capabilities/ai-capability-preview';
import type { AiEvidenceService } from './ai-evidence.service';
import type { EmailTextViewMasking } from '../email/ai-email-ai-views';
import { reviewQueueItemView } from './ai-evidence-views';
import { REVIEW_GROUPS_INPUT, REVIEW_QUEUE_INPUT } from './ai-review-inputs';
import {
  assertVerificationBatchSize,
  MESSAGE_VERIFICATION_INPUT,
  REVIEW_GROUP_VERIFICATION_INPUT,
  REVIEW_SELECTION_VERIFICATION_INPUT,
  verificationLabelText,
} from './ai-verification-input';

const RECLASSIFICATION_WARNING =
  'La verificación queda como evidencia append-only y reclasifica los correos ya procesados de la misma plantilla.';

export type ReadEmailTextMasking = (
  userId: string,
) => Promise<EmailTextViewMasking>;

function maskedText(text: string, masking: EmailTextViewMasking): string {
  return maskEmailPii({
    text,
    holderNames: masking.holderNames,
    holderEmails: masking.holderEmails,
    preserveEmailDomains: masking.preserveEmailDomains,
  });
}

export async function executeReviewQueueList({
  evidence,
  ctx,
  args,
  readMasking,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
  args: unknown;
  readMasking: ReadEmailTextMasking;
}): Promise<JsonObject> {
  const query = REVIEW_QUEUE_INPUT.parse(args);
  const [page, masking] = await Promise.all([
    runIntelligenceAction({
      run: () => evidence.reviewQueue(ctx.userId, query),
    }),
    readMasking(ctx.userId),
  ]);
  return toJsonObject({
    items: page.items.map((item) => reviewQueueItemView(item, masking)),
    counts: page.counts,
    hasMore: page.hasMore,
    nextCursor: page.nextCursor,
  });
}

export async function executeReviewGroupList({
  evidence,
  ctx,
  args,
  readMasking,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
  args: unknown;
  readMasking: ReadEmailTextMasking;
}): Promise<JsonObject> {
  const query = REVIEW_GROUPS_INPUT.parse(args);
  const [page, masking] = await Promise.all([
    runIntelligenceAction({
      run: () => evidence.listReviewGroups(ctx.userId, query),
    }),
    readMasking(ctx.userId),
  ]);
  return toJsonObject({
    ...page,
    items: page.items.map((item) => ({
      ...item,
      fromAddress: maskedText(item.fromAddress, masking),
      sampleSubjects: item.sampleSubjects.map((subject) =>
        maskedText(subject, masking),
      ),
    })),
  });
}

export async function executeReviewGroupVerify({
  evidence,
  ctx,
  args,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const dto = REVIEW_GROUP_VERIFICATION_INPUT.parse(args);
  const result = await runIntelligenceAction({
    notFoundCode: 'REVIEW_GROUP_NOT_FOUND',
    run: () => evidence.verifyReviewGroup(ctx.userId, dto),
  });
  return toJsonObject({ ...result });
}

export async function previewReviewGroupVerify({
  evidence,
  ctx,
  args,
  readMasking,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
  args: unknown;
  readMasking: ReadEmailTextMasking;
}): Promise<AiActionPreview> {
  const dto = REVIEW_GROUP_VERIFICATION_INPUT.parse(args);
  const [state, masking] = await Promise.all([
    runIntelligenceAction({
      notFoundCode: 'REVIEW_GROUP_NOT_FOUND',
      run: () => evidence.previewReviewGroupVerification(ctx.userId, dto),
    }),
    readMasking(ctx.userId),
  ]);
  const label = verificationLabelText(dto);
  const fromAddress = maskedText(dto.fromAddress, masking);
  const groupLabel = `Grupo ${fromAddress}${dto.templateFingerprint ? ` · ${dto.templateFingerprint}` : ''}`;
  const excluded = [
    ...(state.holdoutExcluded
      ? [`${state.holdoutExcluded} en HOLDOUT quedan fuera`]
      : []),
    ...(state.alreadyVerified
      ? [`${state.alreadyVerified} ya verificados`]
      : []),
  ];
  const detail = [
    previewCount(state.pending, 'correo pendiente', 'correos pendientes'),
    label,
    ...excluded,
  ].join(' · ');
  return intelligencePreview({
    summary:
      state.pending === 0
        ? `No hay correos pendientes en el grupo de ${fromAddress}; la verificación no cambia nada`
        : `Se verifican ${previewCount(state.pending, 'correo pendiente', 'correos pendientes')} de ${fromAddress}: ${label}`,
    total: state.pending,
    examples: [
      { label: groupLabel, detail },
      ...state.samples.slice(0, 9).map((sample) => ({
        label: maskedText(sample.subject, masking) || sample.id,
        detail: `${maskedText(sample.fromAddress, masking)} · ${label}`,
      })),
    ],
    warnings: [IRREVERSIBLE_WARNING, RECLASSIFICATION_WARNING],
  });
}

export async function executeMessageVerifyBatch({
  evidence,
  ctx,
  args,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const dto = REVIEW_SELECTION_VERIFICATION_INPUT.parse(args);
  assertVerificationBatchSize(dto.messageIds);
  const result = await runIntelligenceAction({
    notFoundCode: 'EMAIL_MESSAGE_NOT_FOUND',
    run: () => evidence.verifyReviewSelection(ctx.userId, dto),
  });
  return toJsonObject({ ...result });
}

export async function previewMessageVerifyBatch({
  evidence,
  ctx,
  args,
  readMasking,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
  args: unknown;
  readMasking: ReadEmailTextMasking;
}): Promise<AiActionPreview> {
  const dto = REVIEW_SELECTION_VERIFICATION_INPUT.parse(args);
  assertVerificationBatchSize(dto.messageIds);
  const [state, masking] = await Promise.all([
    runIntelligenceAction({
      notFoundCode: 'EMAIL_MESSAGE_NOT_FOUND',
      run: () => evidence.previewReviewSelectionVerification(ctx.userId, dto),
    }),
    readMasking(ctx.userId),
  ]);
  const label = verificationLabelText(dto);
  return intelligencePreview({
    summary: `Se verifican ${previewCount(state.total, 'correo', 'correos')}: ${label}`,
    total: state.total,
    examples: state.samples.map((sample) => ({
      label: maskedText(sample.subject, masking) || sample.id,
      detail: `${maskedText(sample.fromAddress, masking)} · ${label}`,
    })),
    warnings: [IRREVERSIBLE_WARNING, RECLASSIFICATION_WARNING],
  });
}

export async function executeMessageVerify({
  evidence,
  ctx,
  args,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const { messageId, ...dto } = MESSAGE_VERIFICATION_INPUT.parse(args);
  const verification = await runIntelligenceAction({
    notFoundCode: 'EMAIL_MESSAGE_NOT_FOUND',
    run: () => evidence.verifyMessage(ctx.userId, messageId, dto),
  });
  return toJsonObject({ ...verification });
}

export async function previewMessageVerify({
  evidence,
  ctx,
  args,
  readMasking,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
  args: unknown;
  readMasking: ReadEmailTextMasking;
}): Promise<AiActionPreview> {
  const { messageId, ...dto } = MESSAGE_VERIFICATION_INPUT.parse(args);
  const [message, masking] = await Promise.all([
    runIntelligenceAction({
      notFoundCode: 'EMAIL_MESSAGE_NOT_FOUND',
      run: () =>
        evidence.previewMessageVerification(ctx.userId, messageId, dto),
    }),
    readMasking(ctx.userId),
  ]);
  const label = verificationLabelText(dto);
  const subject = maskedText(message.subject, masking) || message.id;
  return intelligencePreview({
    summary: `Se verifica el correo «${subject}»: ${label}`,
    total: 1,
    examples: [
      {
        label: subject,
        detail: `${maskedText(message.fromAddress, masking)} · ${label}`,
      },
    ],
    warnings: [IRREVERSIBLE_WARNING, RECLASSIFICATION_WARNING],
  });
}
