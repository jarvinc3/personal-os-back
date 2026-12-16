import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import {
  AI_ACTION_POLICY_VERSION,
  AI_CAPABILITY_REGISTRY,
  AiCapabilityError,
  type AiActionOutcome,
  type AiActionPlannedStep,
  type AiActionPolicy,
  type AiActionPreview,
  type AiActionUndoBlock,
  type AiActionUndoCheckItem,
  type AiActionUndoInput,
  type AiCapabilityDescriptor,
  type AiCapabilityRegistryPort,
  type AiExecutionContext,
  type JsonObject,
  type JsonValue,
} from '@personal-os/contracts';
import type { AiAction as StoredAiAction } from '@personal-os/database';
import { parseUserPreferences, UsersService } from '@personal-os/users';
import { randomUUID } from 'node:crypto';
import { AiActionsRepository } from '../infrastructure/ai-actions.repository';
import { isJsonObject } from '../../capabilities/ai-capability-definition';
import { aiActionArgumentDigest } from './ai-action-argument-digest';
import { aiActionPreviewDigest, storedPreview } from './ai-action-preview';
import type { AiActionListQuery } from './ai-action-list';
import { AI_ACTION_ORIGIN_TYPE } from './ai-action-origin';
import type { AiActionEmailSource } from './ai-action-source';
import { AiActionSourceService } from './ai-action-source.service';
import { followsUserPreference, isPolicyAllowedFor } from './ai-action-policy';
import { AiActionPolicyService } from './ai-action-policy.service';
import {
  assessActionUndo,
  undoBlocked,
  type AiActionUndoAssessment,
  type AiActionUndoBlocked,
} from './ai-action-undo';
import {
  storedActionView,
  type AiActionHistoryView,
  type StoredAiActionView,
} from './ai-action-view';

/** Código del rechazo cuando la acción ya no se puede deshacer. */
const ACTION_NOT_UNDOABLE_CODE = 'ACTION_NOT_UNDOABLE';

type ActionHistoryViewInput = {
  userId: string;
  action: StoredAiAction;
  source: AiActionEmailSource | null;
};

/** Las filas de una capacidad que el historial manda comprobar al módulo. */
type UndoBatchRequest = {
  userId: string;
  capabilityId: string;
  items: readonly AiActionUndoCheckItem[];
};

/** Contexto interno para una lectura del módulo sin turno: deshacer y vista previa. */
function capabilityContext(userId: string): AiExecutionContext {
  return {
    userId,
    invocationId: randomUUID(),
    correlationId: 'action-undo',
  };
}

/** La vista previa tal como se guarda: el mismo objeto que verá el cliente. */
function previewForStorage(preview: AiActionPreview): JsonObject {
  return {
    summary: preview.summary,
    total: preview.total,
    examples: preview.examples.map((example) => ({ ...example })),
    warnings: [...preview.warnings],
  };
}

/** Lo que la definición inversa lee de la fila guardada. */
function actionUndoInput(action: StoredAiAction): AiActionUndoInput {
  return {
    payload: isJsonObject(action.payload) ? action.payload : {},
    appliedResult: appliedResultOf(action),
    // Sin `executedAt`, la ventana cuenta desde la creación y nunca se alarga.
    executedAt: action.executedAt ?? action.createdAt,
  };
}

/**
 * El resultado que la acción validó, sin el sobre `{ ok, data }` con el que se
 * guarda: la inversa lee el mismo objeto que devolvió el dominio.
 */
function appliedResultOf(action: StoredAiAction): JsonObject | null {
  if (!isJsonObject(action.result)) {
    return null;
  }
  const { data } = action.result;
  return isJsonObject(data) ? data : null;
}

function actionNotUndoable(blocked: AiActionUndoBlocked): HttpException {
  return new HttpException(
    {
      code: ACTION_NOT_UNDOABLE_CODE,
      message: blocked.undoBlockedReason,
      reason: blocked.undoBlockedCode,
      undoable: false,
    },
    HttpStatus.CONFLICT,
  );
}

/** El veredicto de una fila; sin veredicto se publica como no comprobable. */
function assessmentOf(
  assessments: ReadonlyMap<string, AiActionUndoAssessment>,
  actionId: string,
): AiActionUndoAssessment {
  return assessments.get(actionId) ?? undoBlocked('UNDO_CHECK_FAILED');
}

/** Origen de una propuesta: el chat de una conversación o una sugerencia. */
export type ProposalOrigin = {
  type: string;
  reference: string;
  /** Conversación de la que sale la propuesta; falta si no viene del chat. */
  conversationId?: string;
};

/** Proveedor y modelo de la llamada que propuso la acción. */
export type AiActionModel = {
  provider: string;
  model: string;
};

/** Un paso de una acción que toca varios módulos. */
export type AiActionGroupStep = {
  capability: AiCapabilityDescriptor;
  rawArguments: JsonObject;
};

type ProposeActionInput = {
  ctx: AiExecutionContext;
  capability: AiCapabilityDescriptor;
  rawArguments: JsonObject;
  origin: ProposalOrigin;
  /** Llamada que propuso la acción; falta solo en una propuesta sin modelo. */
  model?: AiActionModel;
};

export type AiActionResult = {
  outcome: AiActionOutcome;
  action: StoredAiAction;
};

/** Resultado ya listo para el cliente: la acción con su estado de deshacer. */
export type AiActionOutcomeView = {
  outcome: AiActionResult['outcome'];
  action: AiActionHistoryView;
};

@Injectable()
export class AiActionsService {
  constructor(
    private readonly actions: AiActionsRepository,
    private readonly policy: AiActionPolicyService,
    @Inject(AI_CAPABILITY_REGISTRY)
    private readonly capabilities: AiCapabilityRegistryPort,
    private readonly config: ConfigService<Env, true>,
    private readonly actionSources: AiActionSourceService,
    @Optional()
    private readonly users?: UsersService,
  ) {}

  async propose({
    ctx,
    capability,
    rawArguments,
    origin,
    model,
  }: ProposeActionInput): Promise<AiActionResult> {
    const [first] = await this.proposeAll({
      ctx,
      capability,
      rawArguments,
      origin,
      model,
    });
    if (!first) {
      throw new BadRequestException('La acción no tiene pasos');
    }
    return first;
  }

  /**
   * Propone una capacidad que puede dividirse en varios pasos entre módulos.
   * Un plan ausente conserva la propuesta de una sola acción.
   */
  async proposeAll(input: ProposeActionInput): Promise<AiActionResult[]> {
    const origin = await this.originForCapability(input);
    const plan = await this.planForCapability(input);
    if (!plan) {
      return [
        await this.createProposal({
          ...input,
          origin,
        }),
      ];
    }
    return this.proposeGroup({
      ctx: input.ctx,
      steps: this.groupStepsFromPlan(plan),
      origin,
      model: input.model,
    });
  }

  private async originForCapability({
    ctx,
    capability,
    rawArguments,
    origin,
  }: ProposeActionInput): Promise<ProposalOrigin> {
    if (
      origin.type !== AI_ACTION_ORIGIN_TYPE.CONVERSATION ||
      typeof this.capabilities.resolveActionEmailOrigin !== 'function'
    ) {
      return origin;
    }
    let messageId: string | null;
    try {
      messageId = await this.capabilities.resolveActionEmailOrigin(
        ctx,
        capability.id,
        rawArguments,
      );
    } catch (error) {
      if (
        error instanceof AiCapabilityError &&
        error.code === 'CAPABILITY_INVALID_ARGUMENTS'
      ) {
        return origin;
      }
      throw error;
    }
    if (!messageId) {
      return origin;
    }
    return {
      ...origin,
      type: AI_ACTION_ORIGIN_TYPE.EMAIL,
      reference: messageId,
    };
  }

  private async planForCapability({
    ctx,
    capability,
    rawArguments,
  }: ProposeActionInput): Promise<readonly AiActionPlannedStep[] | null> {
    if (typeof this.capabilities.planAction !== 'function') {
      return null;
    }
    try {
      return await this.capabilities.planAction(
        ctx,
        capability.id,
        rawArguments,
      );
    } catch (error) {
      if (
        error instanceof AiCapabilityError &&
        error.code === 'CAPABILITY_INVALID_ARGUMENTS'
      ) {
        return null;
      }
      throw error;
    }
  }

  private groupStepsFromPlan(
    planned: readonly AiActionPlannedStep[],
  ): readonly AiActionGroupStep[] {
    const descriptors = new Map(
      this.capabilities
        .discover()
        .map((descriptor) => [descriptor.id, descriptor]),
    );
    return planned.map((step) => {
      const capability = descriptors.get(step.capabilityId);
      if (!capability) {
        throw new AiCapabilityError(
          'CAPABILITY_NOT_FOUND',
          `Capability ${step.capabilityId} is not registered`,
          { capabilityId: step.capabilityId },
        );
      }
      return { capability, rawArguments: step.arguments };
    });
  }

  /**
   * Propuesta originada en una sugerencia de vista. La acción sigue la misma
   * política AI-10 y nunca se aplica sin confirmación.
   */
  async proposeFromSuggestion({
    ctx,
    capability,
    rawArguments,
    suggestionId,
    model,
  }: {
    ctx: AiExecutionContext;
    capability: AiCapabilityDescriptor;
    rawArguments: JsonObject;
    suggestionId: string;
    model?: AiActionModel;
  }): Promise<AiActionResult> {
    return this.createProposal({
      ctx,
      capability,
      rawArguments,
      origin: {
        type: AI_ACTION_ORIGIN_TYPE.SUGGESTION,
        reference: suggestionId,
      },
      model,
    });
  }

  /**
   * Propuesta nacida de un correo. El origen lo fija el back con el mensaje del
   * que salió y la confirmación es obligatoria aunque el dueño la tenga
   * desactivada; `FORBIDDEN` sigue bloqueando.
   */
  async proposeFromEmail({
    ctx,
    capability,
    rawArguments,
    emailMessageId,
    model,
  }: {
    ctx: AiExecutionContext;
    capability: AiCapabilityDescriptor;
    rawArguments: JsonObject;
    emailMessageId: string;
    model?: AiActionModel;
  }): Promise<AiActionResult> {
    return this.createProposal({
      ctx,
      capability,
      rawArguments,
      origin: {
        type: AI_ACTION_ORIGIN_TYPE.EMAIL,
        reference: emailMessageId,
      },
      model,
    });
  }

  /**
   * Registra una acción que toca varios módulos como pasos separados: una fila
   * por paso, unidas por un identificador de grupo. Si un paso falla, el grupo
   * se detiene: los pendientes quedan cancelados y los aplicados conservan su
   * estado, sin revertir nada.
   */
  async proposeGroup({
    ctx,
    steps,
    origin,
    model,
  }: {
    ctx: AiExecutionContext;
    steps: readonly AiActionGroupStep[];
    origin: ProposalOrigin;
    model?: AiActionModel;
  }): Promise<AiActionResult[]> {
    if (steps.length === 0) {
      throw new BadRequestException('La acción no tiene pasos');
    }

    const groupId = randomUUID();
    const results: AiActionResult[] = [];

    for (const step of steps) {
      const result = await this.createProposal({
        ctx,
        capability: step.capability,
        rawArguments: step.rawArguments,
        origin,
        model,
        groupId,
      });
      results.push(result);
      if (result.outcome === 'FAILED' || result.outcome === 'FORBIDDEN') {
        break;
      }
    }

    return results;
  }

  private async createProposal({
    ctx,
    capability,
    rawArguments,
    origin,
    model,
    groupId,
  }: {
    ctx: AiExecutionContext;
    capability: AiCapabilityDescriptor;
    rawArguments: JsonObject;
    origin: ProposalOrigin;
    model?: AiActionModel;
    /** Grupo de pasos; falta en una acción suelta. */
    groupId?: string;
  }): Promise<AiActionResult> {
    const proposedBy = {
      provider: model?.provider,
      model: model?.model,
    };
    const decision = this.policy.decide({
      capability,
      confirmBeforeActions: followsUserPreference(capability)
        ? await this.confirmBeforeActions(ctx.userId)
        : true,
      emailDerived: origin.type === AI_ACTION_ORIGIN_TYPE.EMAIL,
    });
    let payload: JsonObject;
    try {
      payload = this.capabilities.validateInput(capability.id, rawArguments);
    } catch (error) {
      const action = await this.actions.create({
        originType: origin.type,
        originReference: origin.reference,
        conversationId: origin.conversationId,
        userId: ctx.userId,
        actionType: capability.id,
        targetModule: capability.moduleSlug,
        actionVersion: capability.version,
        groupId,
        payload: rawArguments,
        policy: decision,
        policyVersion: AI_ACTION_POLICY_VERSION,
        argumentDigest: aiActionArgumentDigest(rawArguments),
        ...proposedBy,
        status: 'FAILED',
        result: { ok: false, error: this.errorCode(error) },
      });
      await this.cancelPendingStepsOfGroup(action);
      return { outcome: 'FAILED', action };
    }

    const argumentDigest = aiActionArgumentDigest(payload);
    if (decision === 'FORBIDDEN') {
      const action = await this.actions.create({
        originType: origin.type,
        originReference: origin.reference,
        conversationId: origin.conversationId,
        userId: ctx.userId,
        actionType: capability.id,
        targetModule: capability.moduleSlug,
        actionVersion: capability.version,
        groupId,
        payload,
        policy: decision,
        policyVersion: AI_ACTION_POLICY_VERSION,
        argumentDigest,
        ...proposedBy,
        status: 'FAILED',
        result: { ok: false, error: 'ACTION_FORBIDDEN' },
      });
      await this.cancelPendingStepsOfGroup(action);
      return { outcome: 'FORBIDDEN', action };
    }

    let preview: AiActionPreview | null;
    try {
      preview = await this.capabilities.preview(ctx, capability.id, payload);
    } catch (error) {
      const action = await this.actions.create({
        originType: origin.type,
        originReference: origin.reference,
        conversationId: origin.conversationId,
        userId: ctx.userId,
        actionType: capability.id,
        targetModule: capability.moduleSlug,
        actionVersion: capability.version,
        groupId,
        payload,
        policy: decision,
        policyVersion: AI_ACTION_POLICY_VERSION,
        argumentDigest,
        ...proposedBy,
        status: 'FAILED',
        result: { ok: false, error: this.errorCode(error) },
      });
      await this.cancelPendingStepsOfGroup(action);
      return { outcome: 'FAILED', action };
    }

    const action = await this.actions.create({
      originType: origin.type,
      originReference: origin.reference,
      conversationId: origin.conversationId,
      userId: ctx.userId,
      actionType: capability.id,
      targetModule: capability.moduleSlug,
      actionVersion: capability.version,
      groupId,
      payload,
      preview: preview ? previewForStorage(preview) : undefined,
      policy: decision,
      policyVersion: AI_ACTION_POLICY_VERSION,
      argumentDigest,
      ...proposedBy,
      status: decision === 'AUTO_ALLOWED' ? 'RUNNING' : undefined,
    });

    if (decision === 'CONFIRM_REQUIRED') {
      return { outcome: 'PENDING_CONFIRMATION', action };
    }

    return this.executeClaimed(ctx.userId, action, 'AUTO_ALLOWED');
  }

  /**
   * `ai.confirmBeforeActions` del dueño. Sin la API pública de usuarios a mano
   * se propone, que es el lado seguro: nunca se aplica sola.
   */
  private async confirmBeforeActions(userId: string): Promise<boolean> {
    if (!this.users) {
      return true;
    }
    const profile = await this.users.findById(userId);
    return parseUserPreferences(profile.preferences, {
      locale: profile.locale,
      timezone: profile.timezone,
    }).ai.confirmBeforeActions;
  }

  async listForUser(
    userId: string,
    query: AiActionListQuery,
  ): Promise<AiActionHistoryView[]> {
    const actions = await this.actions.listForUser(userId, query);
    const [sourcesByAction, assessments] = await Promise.all([
      this.actionSources.forActions(userId, actions),
      this.undoAssessments(userId, actions),
    ]);
    return actions.map((action) => ({
      ...storedActionView(action, sourcesByAction.get(action.id) ?? null),
      ...assessmentOf(assessments, action.id),
    }));
  }

  /** Fuente mínima del correo por acción; `null` si no viene de uno. */
  sourcesForActions(
    userId: string,
    actions: readonly StoredAiAction[],
  ): Promise<ReadonlyMap<string, AiActionEmailSource | null>> {
    return this.actionSources.forActions(userId, actions);
  }

  /** Una acción propia, con su estado actual aunque ya esté resuelta. */
  async find(userId: string, actionId: string): Promise<StoredAiAction> {
    const action = await this.actions.findById(actionId, userId);
    if (!action) {
      throw new NotFoundException('Acción no encontrada');
    }
    return action;
  }

  /** Una acción del historial, con el estado de su deshacer. */
  async findView(
    userId: string,
    actionId: string,
  ): Promise<AiActionHistoryView> {
    const action = await this.find(userId, actionId);
    return this.historyView({
      userId,
      action,
      source: await this.sourceForAction(userId, action),
    });
  }

  /** Acciones propuestas dentro de una conversación, listas para pintar. */
  async listForConversation(
    userId: string,
    conversationId: string,
  ): Promise<StoredAiActionView[]> {
    const actions = await this.actions.listByConversation(
      userId,
      conversationId,
    );
    const sourcesByAction = await this.actionSources.forActions(
      userId,
      actions,
    );
    return actions.map((action) =>
      storedActionView(action, sourcesByAction.get(action.id) ?? null),
    );
  }

  async confirm(
    userId: string,
    actionId: string,
  ): Promise<AiActionOutcomeView> {
    return this.outcomeView(
      userId,
      await this.confirmPending(userId, actionId),
    );
  }

  private async confirmPending(
    userId: string,
    actionId: string,
  ): Promise<AiActionResult> {
    const action = await this.actions.findById(actionId, userId);
    if (!action) {
      throw new NotFoundException('Acción no encontrada');
    }
    if (action.status === 'SUCCESS') {
      return { outcome: 'ALREADY_EXECUTED', action };
    }
    if (action.status === 'RUNNING') {
      return { outcome: 'ALREADY_CLAIMED', action };
    }
    if (action.status !== 'PENDING') {
      throw new ConflictException(`La acción está ${action.status}`);
    }
    if (action.policy !== 'CONFIRM_REQUIRED') {
      throw new ConflictException('La acción no requiere confirmación');
    }
    const refreshed = await this.refreshPreviewIfChanged(userId, action);
    if (refreshed) {
      return refreshed;
    }
    const claimed = await this.actions.claimForExecution(actionId, userId);
    if (!claimed) {
      const latest = await this.actions.findById(actionId, userId);
      if (!latest) {
        throw new NotFoundException('Acción no encontrada');
      }
      if (latest.status === 'SUCCESS') {
        return { outcome: 'ALREADY_EXECUTED', action: latest };
      }
      if (latest.status === 'RUNNING') {
        return { outcome: 'ALREADY_CLAIMED', action: latest };
      }
      throw new ConflictException(`La acción está ${latest.status}`);
    }
    return this.executeClaimed(userId, claimed, 'CONFIRM_REQUIRED');
  }

  async cancel(userId: string, actionId: string): Promise<AiActionOutcomeView> {
    return this.outcomeView(userId, await this.cancelPending(userId, actionId));
  }

  private async cancelPending(
    userId: string,
    actionId: string,
  ): Promise<AiActionResult> {
    const action = await this.actions.findById(actionId, userId);
    if (!action) {
      throw new NotFoundException('Acción no encontrada');
    }
    if (action.status === 'SUCCESS') {
      return { outcome: 'ALREADY_EXECUTED', action };
    }
    if (action.status === 'RUNNING') {
      return { outcome: 'ALREADY_CLAIMED', action };
    }
    if (action.status === 'CANCELLED') {
      return { outcome: 'CANCELLED', action };
    }
    if (action.status !== 'PENDING') {
      throw new ConflictException(`La acción está ${action.status}`);
    }
    if (action.policy !== 'CONFIRM_REQUIRED') {
      throw new ConflictException('La acción no puede cancelarse');
    }
    const cancelled = await this.actions.claimForCancel(actionId, userId);
    if (cancelled) {
      return { outcome: 'CANCELLED', action: cancelled };
    }
    const latest = await this.actions.findById(actionId, userId);
    if (!latest) {
      throw new NotFoundException('Acción no encontrada');
    }
    if (latest.status === 'SUCCESS') {
      return { outcome: 'ALREADY_EXECUTED', action: latest };
    }
    if (latest.status === 'RUNNING') {
      return { outcome: 'ALREADY_CLAIMED', action: latest };
    }
    throw new ConflictException(`La acción está ${latest.status}`);
  }

  /**
   * Deshace una acción aplicada. La ventana y el estado salen de la regla pura;
   * el módulo comprueba que el registro sigue intacto y aplica la inversa.
   * Repetir el deshacer no duplica el efecto: la marca se escribe una sola vez.
   */
  async undo(userId: string, actionId: string): Promise<AiActionOutcomeView> {
    return this.outcomeView(userId, await this.undoApplied(userId, actionId));
  }

  /**
   * Recalcula lo que la acción va a afectar justo antes de aplicarla. Si cambió
   * desde que el usuario la vio, no se aplica: la propuesta queda pendiente con
   * la vista previa nueva y el cliente avisa. Devuelve `null` cuando nada cambió.
   */
  private async refreshPreviewIfChanged(
    userId: string,
    action: StoredAiAction,
  ): Promise<AiActionResult | null> {
    const payload = isJsonObject(action.payload) ? action.payload : {};
    let current: AiActionPreview | null;
    try {
      current = await this.capabilities.preview(
        capabilityContext(userId),
        action.actionType,
        payload,
      );
    } catch (error) {
      return this.failPending(action, this.errorCode(error));
    }
    if (!current) {
      return null;
    }
    const previous = storedPreview(action.preview);
    if (
      previous &&
      aiActionPreviewDigest(previous) === aiActionPreviewDigest(current)
    ) {
      return null;
    }
    const updated = await this.actions.replacePreview({
      id: action.id,
      userId,
      preview: previewForStorage(current),
    });
    if (!updated) {
      throw new ConflictException(`La acción está ${action.status}`);
    }
    return { outcome: 'PREVIEW_CHANGED', action: updated };
  }

  /** Una propuesta que ya no se puede aplicar no queda colgada: se cierra. */
  private async failPending(
    action: StoredAiAction,
    code: string,
  ): Promise<AiActionResult> {
    const failed = await this.actions.failPending({
      id: action.id,
      userId: action.userId,
      error: code,
    });
    if (!failed) {
      throw new ConflictException(`La acción está ${action.status}`);
    }
    await this.cancelPendingStepsOfGroup(failed);
    return { outcome: 'FAILED', action: failed };
  }

  private async undoApplied(
    userId: string,
    actionId: string,
  ): Promise<AiActionResult> {
    const action = await this.find(userId, actionId);
    if (action.undoneAt) {
      return { outcome: 'ALREADY_UNDONE', action };
    }
    const { descriptor, assessment } = this.undoState(action);
    if (!descriptor) {
      throw actionNotUndoable(undoBlocked('UNDO_CAPABILITY_MISSING'));
    }
    if (!assessment.undoable) {
      throw actionNotUndoable(assessment);
    }
    const undone = await this.capabilities.undo(
      capabilityContext(userId),
      descriptor.id,
      actionUndoInput(action),
    );
    if ('blocked' in undone) {
      throw actionNotUndoable(undoBlocked(undone.blocked));
    }
    const marked = await this.actions.markUndone({
      id: action.id,
      userId,
      undoPayload: { data: undone.undone },
    });
    if (marked) {
      return { outcome: 'UNDONE', action: marked };
    }
    // Otra petición deshizo la misma acción mientras esta corría.
    return {
      outcome: 'ALREADY_UNDONE',
      action: await this.find(userId, actionId),
    };
  }

  /** Resultado para el cliente: la acción con lo que necesita el botón Deshacer. */
  private async outcomeView(
    userId: string,
    result: AiActionResult,
  ): Promise<AiActionOutcomeView> {
    return {
      outcome: result.outcome,
      action: await this.historyView({
        userId,
        action: result.action,
        source: await this.sourceForAction(userId, result.action),
      }),
    };
  }

  private async sourceForAction(
    userId: string,
    action: StoredAiAction,
  ): Promise<AiActionEmailSource | null> {
    const sourcesByAction = await this.actionSources.forActions(userId, [
      action,
    ]);
    return sourcesByAction.get(action.id) ?? null;
  }

  private async historyView({
    userId,
    action,
    source,
  }: ActionHistoryViewInput): Promise<AiActionHistoryView> {
    const assessments = await this.undoAssessments(userId, [action]);
    return {
      ...storedActionView(action, source),
      ...assessmentOf(assessments, action.id),
    };
  }

  /**
   * El estado del deshacer de una página: la regla pura fila por fila y, para
   * las acciones que siguen en juego, una comprobación agrupada por capacidad.
   * Así las consultas al módulo no crecen con las filas de la página.
   */
  private async undoAssessments(
    userId: string,
    actions: readonly StoredAiAction[],
  ): Promise<ReadonlyMap<string, AiActionUndoAssessment>> {
    const assessments = new Map<string, AiActionUndoAssessment>();
    const itemsByCapability = new Map<string, AiActionUndoCheckItem[]>();
    for (const action of actions) {
      const { descriptor, assessment } = this.undoState(action);
      assessments.set(action.id, assessment);
      if (!assessment.undoable || !descriptor) {
        continue;
      }
      const items = itemsByCapability.get(descriptor.id) ?? [];
      items.push({ actionId: action.id, input: actionUndoInput(action) });
      itemsByCapability.set(descriptor.id, items);
    }
    const checkedByCapability = await Promise.all(
      [...itemsByCapability].map(async ([capabilityId, items]) => ({
        items,
        verdicts: await this.moduleUndoVerdicts({
          userId,
          capabilityId,
          items,
        }),
      })),
    );
    for (const { items, verdicts } of checkedByCapability) {
      for (const { actionId } of items) {
        if (!verdicts.has(actionId)) {
          assessments.set(actionId, undoBlocked('UNDO_CHECK_FAILED'));
          continue;
        }
        const blocked = verdicts.get(actionId);
        if (blocked) {
          assessments.set(actionId, undoBlocked(blocked));
        }
      }
    }
    return assessments;
  }

  /**
   * Lo que el módulo responde para las filas de una capacidad, en una sola
   * comprobación.
   */
  private async moduleUndoVerdicts({
    userId,
    capabilityId,
    items,
  }: UndoBatchRequest): Promise<ReadonlyMap<string, AiActionUndoBlock | null>> {
    try {
      return await this.capabilities.undoCheckBatch(
        capabilityContext(userId),
        capabilityId,
        items,
      );
    } catch {
      // Sin respuesta del módulo no hay veredicto: sus filas se publican como
      // no comprobables y el resto del historial se sirve igual.
      return new Map();
    }
  }

  /**
   * La definición de la acción y el veredicto genérico de su deshacer. Las dos
   * salidas del deshacer leen este mismo par, así que la regla y la definición
   * no pueden divergir entre el historial y la petición.
   */
  private undoState(action: StoredAiAction): {
    descriptor: AiCapabilityDescriptor | undefined;
    assessment: AiActionUndoAssessment;
  } {
    const descriptor = this.capabilities
      .discover()
      .find((candidate) => candidate.id === action.actionType);
    return {
      descriptor,
      assessment: assessActionUndo({
        action,
        descriptor,
        now: new Date(),
        windowDays: this.undoWindowDays(),
      }),
    };
  }

  private undoWindowDays(): number {
    return this.config.get('AI_ACTION_UNDO_WINDOW_DAYS', { infer: true });
  }

  private async executeClaimed(
    userId: string,
    claimed: StoredAiAction,
    expectedPolicy: Exclude<AiActionPolicy, 'FORBIDDEN'>,
  ): Promise<AiActionResult> {
    const descriptor = this.capabilities
      .discover()
      .find((candidate) => candidate.id === claimed.actionType);
    const emailDerived = claimed.originType === AI_ACTION_ORIGIN_TYPE.EMAIL;
    if (
      !descriptor ||
      descriptor.moduleSlug !== claimed.targetModule ||
      !isPolicyAllowedFor({
        capability: descriptor,
        policy: claimed.policy,
        emailDerived,
      }) ||
      claimed.policy !== expectedPolicy ||
      claimed.policyVersion !== AI_ACTION_POLICY_VERSION
    ) {
      return this.failClaimed(claimed, 'ACTION_POLICY_CHANGED');
    }

    const payload = claimed.payload as JsonObject;
    const digest = aiActionArgumentDigest(payload);
    if (!claimed.argumentDigest || claimed.argumentDigest !== digest) {
      return this.failClaimed(claimed, 'ACTION_PAYLOAD_INTEGRITY_FAILED');
    }

    const ctx: AiExecutionContext = {
      userId,
      invocationId: claimed.id,
      correlationId: claimed.originReference ?? claimed.id,
      authorization: {
        actionId: claimed.id,
        capabilityId: claimed.actionType,
        argumentDigest: digest,
        policyVersion: claimed.policyVersion,
        decision: expectedPolicy,
        emailDerived,
      },
    };
    let result: JsonValue;
    try {
      result = await this.capabilities.execute(
        ctx,
        claimed.actionType,
        payload,
      );
    } catch (error) {
      return this.failClaimed(claimed, this.errorCode(error));
    }
    await this.actions.updateStatus(claimed.id, userId, 'SUCCESS', {
      ok: true,
      data: result,
    });
    const completed = await this.actions.findById(claimed.id, userId);
    if (!completed) {
      throw new NotFoundException('Acción no encontrada');
    }
    return { outcome: 'EXECUTED', action: completed };
  }

  /**
   * Un paso fallido detiene el grupo: los pendientes quedan cancelados y los ya
   * aplicados conservan su estado. Nada se revierte.
   */
  private async cancelPendingStepsOfGroup(
    action: StoredAiAction,
  ): Promise<void> {
    if (!action.groupId) {
      return;
    }
    await this.actions.cancelPendingInGroup({
      groupId: action.groupId,
      userId: action.userId,
      exceptActionId: action.id,
    });
  }

  private async failClaimed(
    action: StoredAiAction,
    code: string,
  ): Promise<AiActionResult> {
    await this.actions.updateStatus(action.id, action.userId, 'FAILED', {
      ok: false,
      error: code,
    });
    await this.cancelPendingStepsOfGroup(action);
    const failed = await this.actions.findById(action.id, action.userId);
    if (!failed) {
      throw new NotFoundException('Acción no encontrada');
    }
    return { outcome: 'FAILED', action: failed };
  }

  private errorCode(error: unknown): string {
    return error instanceof AiCapabilityError
      ? error.code
      : 'CAPABILITY_EXECUTION_FAILED';
  }
}
