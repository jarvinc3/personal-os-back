import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  AI_CAPABILITY_REGISTRY,
  NOTIFICATION_INTENT_SINK,
  StructuredInferenceOutputError,
  type AiCapabilityDescriptor,
  type AiCapabilityRegistryPort,
  type NotificationIntentSink,
} from '@personal-os/contracts';
import { parseUserPreferences, UsersService } from '@personal-os/users';
import { randomUUID } from 'node:crypto';
import {
  AGENT_ACTION_KIND,
  agentActionContext,
} from '../actions/application/ai-action-view';
import { signalEmailMessageId } from '../actions/application/ai-action-source';
import { AiActionsService } from '../actions/application/ai-actions.service';
import type { AiActionModel } from '../actions/application/ai-actions.service';
import { ViewSuggestionBudgetService } from '../suggestions/application/view-suggestion-budget.service';
import {
  ProactiveSuggestionGenerator,
  type GeneratedProactiveAction,
  type ProactiveReasoningInput,
} from './proactive-suggestion.generator';
import {
  ProactiveSuggestionStore,
  type ProactiveSuggestionRow,
} from './proactive.store';
import {
  consumptionReviewReason,
  isRelevantSignal,
  proactiveWindowStart,
} from './proactive-relevance';

export type ProactiveDecisionOutcome =
  'IGNORED' | 'DUPLICATE' | 'LIMITED' | 'SUGGESTED' | 'FAILED';

export type ProactiveDecision = { outcome: ProactiveDecisionOutcome };

export type ProactiveSuggestionView = {
  id: string;
  signalId: string;
  signalType: string;
  title: string;
  body: string;
  actionId: string | null;
  createdAt: string;
};

export type ProactiveSuggestionListView = {
  suggestions: ProactiveSuggestionView[];
  limits: {
    discarded: number;
    windowStartedAt: string | null;
  };
};

type ReasoningAttempt =
  | { outcome: 'GENERATED'; suggestion: GeneratedProactiveSuccess }
  | { outcome: 'FAILED'; knownCostUsd: number | null };

type GeneratedProactiveSuccess = Awaited<
  ReturnType<ProactiveSuggestionGenerator['generate']>
>;

/** Acción propuesta por la sugerencia, con el módulo que abre el chat. */
type ProposedAgentAction = { actionId: string; targetModule: string };

const NOTIFICATION_TYPE = 'AI_PROACTIVE_SUGGESTION';
const NOTIFICATION_SOURCE_DOMAIN = 'INTELLIGENCE';
const FALLBACK_REVIEW_REASON = 'REVIEW_REQUIRED';

/**
 * Decide si un evento merece atención y, solo entonces, pide una sugerencia.
 * La relevancia es determinista: un evento sin relevancia no llega al modelo,
 * no gasta presupuesto y no notifica.
 */
@Injectable()
export class AiProactiveService {
  private readonly logger = new Logger(AiProactiveService.name);

  constructor(
    private readonly signals: ProactiveSuggestionStore,
    private readonly budget: ViewSuggestionBudgetService,
    private readonly generator: ProactiveSuggestionGenerator,
    private readonly actions: AiActionsService,
    @Inject(AI_CAPABILITY_REGISTRY)
    private readonly capabilities: AiCapabilityRegistryPort,
    private readonly users: UsersService,
    @Optional()
    @Inject(NOTIFICATION_INTENT_SINK)
    private readonly notifications?: NotificationIntentSink,
  ) {}

  /**
   * Procesa una señal ya enrutada. Repetir la misma señal no crea una segunda
   * sugerencia, y sin ritmo, cupo o presupuesto no se razona: se cuenta el
   * evento omitido.
   */
  async consider({
    userId,
    signalId,
  }: {
    userId: string;
    signalId: string;
  }): Promise<ProactiveDecision> {
    const signal = await this.signals.findSignal({ userId, signalId });
    if (!signal || !isRelevantSignal(signal)) {
      return { outcome: 'IGNORED' };
    }
    if (!(await this.proactiveEnabled(userId))) {
      return { outcome: 'IGNORED' };
    }
    const existing = await this.signals.findSuggestion({ userId, signalId });
    if (existing) {
      return { outcome: 'DUPLICATE' };
    }
    const costDate = await this.budget.reserve(userId);
    if (!costDate) {
      await this.signals.recordDiscard({
        userId,
        windowStartedAt: proactiveWindowStart(new Date()),
      });
      return { outcome: 'LIMITED' };
    }
    const reasoning = await this.reason({
      userId,
      signalId,
      signalType: signal.type,
      reviewReason:
        consumptionReviewReason(signal.payload) ?? FALLBACK_REVIEW_REASON,
    });
    if (reasoning.outcome === 'FAILED') {
      await this.settleFailedReservation({ userId, costDate, reasoning });
      return { outcome: 'FAILED' };
    }
    await this.budget.settle({
      costDate,
      actualCostUsd: reasoning.suggestion.costUsd,
    });
    const suggestion = await this.signals.create({
      userId,
      signalId,
      signalType: signal.type,
      title: reasoning.suggestion.title,
      body: reasoning.suggestion.body,
    });
    if (!suggestion) {
      return { outcome: 'DUPLICATE' };
    }
    const action = await this.proposeAction({
      userId,
      suggestionId: suggestion.id,
      emailMessageId: signalEmailMessageId(signal),
      action: reasoning.suggestion.action,
      model: {
        provider: reasoning.suggestion.provider,
        model: reasoning.suggestion.model,
      },
    });
    if (action) {
      await this.signals.setActionId({
        userId,
        suggestionId: suggestion.id,
        actionId: action.actionId,
      });
    }
    await this.notify({ userId, signalId, suggestion, action });
    return { outcome: 'SUGGESTED' };
  }

  async listForUser(userId: string): Promise<ProactiveSuggestionListView> {
    if (!(await this.proactiveEnabled(userId))) {
      return {
        suggestions: [],
        limits: { discarded: 0, windowStartedAt: null },
      };
    }
    const [suggestions, discard] = await Promise.all([
      this.signals.listForUser(userId),
      this.signals.findDiscard(userId),
    ]);
    const currentWindow = proactiveWindowStart(new Date()).getTime();
    const inWindow =
      discard && discard.windowStartedAt.getTime() === currentWindow
        ? discard
        : null;
    return {
      suggestions: suggestions.map(toSuggestionView),
      limits: {
        discarded: inWindow?.discarded ?? 0,
        windowStartedAt: inWindow?.windowStartedAt.toISOString() ?? null,
      },
    };
  }

  /** La preferencia del dueño decide si su cuenta recibe ayuda proactiva. */
  private async proactiveEnabled(userId: string): Promise<boolean> {
    const profile = await this.users.findById(userId);
    return parseUserPreferences(profile.preferences, {
      locale: profile.locale,
      timezone: profile.timezone,
    }).ai.proactiveInsights;
  }

  private async reason(
    input: ProactiveReasoningInput,
  ): Promise<ReasoningAttempt> {
    try {
      return {
        outcome: 'GENERATED',
        suggestion: await this.generator.generate(input),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(`Proactive suggestion failed: ${message}`);
      return {
        outcome: 'FAILED',
        knownCostUsd:
          error instanceof StructuredInferenceOutputError
            ? error.costUsd
            : null,
      };
    }
  }

  private async settleFailedReservation({
    userId,
    costDate,
    reasoning,
  }: {
    userId: string;
    costDate: Date;
    reasoning: Extract<ReasoningAttempt, { outcome: 'FAILED' }>;
  }): Promise<void> {
    await this.budget.settle({
      costDate,
      actualCostUsd: reasoning.knownCostUsd ?? 0,
    });
    if (reasoning.knownCostUsd === null) {
      await this.budget.releaseDailyCall(userId);
    }
  }

  /**
   * La acción propuesta nace de una capacidad `WRITE` con confirmación y pasa
   * por la política AI-10: nunca se aplica sola. Si la señal vino de un correo,
   * guarda ese origen y la confirmación es obligatoria.
   */
  private async proposeAction({
    userId,
    suggestionId,
    emailMessageId,
    action,
    model,
  }: {
    userId: string;
    suggestionId: string;
    emailMessageId: string | null;
    action: GeneratedProactiveAction | undefined;
    model: AiActionModel;
  }): Promise<ProposedAgentAction | null> {
    if (!action) {
      return null;
    }
    const descriptor = this.capabilities
      .discover()
      .find(
        (capability: AiCapabilityDescriptor) =>
          capability.id === action.actionType,
      );
    if (
      !descriptor ||
      descriptor.effect !== 'WRITE' ||
      descriptor.actionPolicy !== 'CONFIRM_REQUIRED'
    ) {
      this.logger.warn(
        `Discarded proactive action ${action.actionType}: not a confirmable write capability`,
      );
      return null;
    }
    try {
      this.capabilities.validateInput(descriptor.id, action.arguments);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(
        `Discarded proactive action ${action.actionType}: ${message}`,
      );
      return null;
    }
    // Misma propuesta; solo cambia de dónde se guarda el origen.
    const proposalInput = {
      ctx: {
        userId,
        invocationId: randomUUID(),
        correlationId: suggestionId,
      },
      capability: descriptor,
      rawArguments: action.arguments,
      model,
    };
    const proposal = emailMessageId
      ? await this.actions.proposeFromEmail({
          ...proposalInput,
          emailMessageId,
        })
      : await this.actions.proposeFromSuggestion({
          ...proposalInput,
          suggestionId,
        });
    return proposal.outcome === 'PENDING_CONFIRMATION'
      ? {
          actionId: proposal.action.id,
          targetModule: proposal.action.targetModule,
        }
      : null;
  }

  private async notify({
    userId,
    signalId,
    suggestion,
    action,
  }: {
    userId: string;
    signalId: string;
    suggestion: ProactiveSuggestionRow;
    action: ProposedAgentAction | null;
  }): Promise<void> {
    if (!this.notifications) {
      return;
    }
    try {
      await this.notifications.submit({
        schemaVersion: 1,
        userId,
        sourceDomain: NOTIFICATION_SOURCE_DOMAIN,
        type: NOTIFICATION_TYPE,
        title: suggestion.title,
        body: suggestion.body,
        ...(action
          ? {
              data: {
                actionId: action.actionId,
                kind: AGENT_ACTION_KIND,
                context: agentActionContext(action.targetModule),
              },
            }
          : {}),
        requestedChannels: ['IN_APP'],
        deduplicationKey: `ai-proactive:${userId}:${signalId}`,
        occurredAt: new Date().toISOString(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(`Proactive suggestion notice failed: ${message}`);
    }
  }
}

function toSuggestionView(
  suggestion: ProactiveSuggestionRow,
): ProactiveSuggestionView {
  return {
    id: suggestion.id,
    signalId: suggestion.signalId,
    signalType: suggestion.signalType,
    title: suggestion.title,
    body: suggestion.body,
    actionId: suggestion.actionId,
    createdAt: suggestion.createdAt.toISOString(),
  };
}
