import { DAY_MS, MINUTE_MS } from '@personal-os/contracts';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import {
  AI_CAPABILITY_REGISTRY,
  StructuredInferenceOutputError,
  type AiCapabilityDescriptor,
  type AiCapabilityRegistryPort,
} from '@personal-os/contracts';
import { randomUUID } from 'node:crypto';
import {
  AiActionsService,
  type AiActionModel,
} from '../../actions/application/ai-actions.service';
import { ViewSuggestionBudgetService } from './view-suggestion-budget.service';
import { BudgetViewSuggestionPlanner } from './budget-view-suggestion.planner';
import {
  type PlannedBudgetSuggestion,
  type ViewSuggestionBadge,
} from './budget-view-suggestions';
import {
  ViewSuggestionGenerator,
  type GeneratedSuggestion,
  type GeneratedSuggestionAction,
  type GeneratedSuggestions,
} from './view-suggestion.generator';
import {
  resolveViewSuggestionScope,
  viewSuggestionKey,
  type ViewSuggestionScope,
} from './view-suggestion-scope';
import {
  MAX_VIEW_SUGGESTIONS,
  MAX_TRACKED_DISMISSAL_KEYS,
} from './view-suggestion-limits';
import {
  ViewSuggestionStore,
  type StoredViewSuggestion,
  type StoredViewSuggestionAction,
} from '../infrastructure/view-suggestion.store';

export type ViewSuggestionActionView = {
  id: string;
  actionType: string;
  targetModule: string;
  policy: StoredViewSuggestionAction['policy'];
  status: StoredViewSuggestionAction['status'];
  payload: unknown;
};

export type ViewSuggestionView = {
  id: string;
  label: string;
  prompt: string;
  badge: ViewSuggestionBadge | null;
  action: ViewSuggestionActionView | null;
};

type PendingSuggestion = GeneratedSuggestion & { suggestionKey: string };

function toActionView(
  action: StoredViewSuggestionAction,
): ViewSuggestionActionView {
  return {
    id: action.id,
    actionType: action.actionType,
    targetModule: action.targetModule,
    policy: action.policy,
    status: action.status,
    payload: action.payload,
  };
}

type GenerationAttempt =
  | { outcome: 'GENERATED'; generated: GeneratedSuggestions }
  | { outcome: 'FAILED'; knownCostUsd: number | null };

/**
 * Lista las sugerencias activas de una vista. Si la caché venció, pide al
 * modelo; sin cupo, ritmo o presupuesto devuelve una fila vacía sin error.
 */
@Injectable()
export class ViewSuggestionsService {
  private readonly logger = new Logger(ViewSuggestionsService.name);

  constructor(
    private readonly suggestions: ViewSuggestionStore,
    private readonly budget: ViewSuggestionBudgetService,
    private readonly generator: ViewSuggestionGenerator,
    private readonly budgetPlanner: BudgetViewSuggestionPlanner,
    private readonly actions: AiActionsService,
    @Inject(AI_CAPABILITY_REGISTRY)
    private readonly capabilities: AiCapabilityRegistryPort,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Devuelve la caché vigente de la vista o la genera y la guarda: el GET solo
   * escribe cuando no hay sugerencias activas.
   */
  async resolveForView({
    userId,
    route,
    view,
    sheet,
  }: {
    userId: string;
    route: string;
    view?: string;
    sheet?: string;
  }): Promise<ViewSuggestionView[]> {
    const scope = resolveViewSuggestionScope({ route, view, sheet });
    if (isBudgetView(scope)) {
      return this.resolveBudgetSuggestions({ userId, scope });
    }
    const now = new Date();
    const cached = await this.suggestions.findActive({
      userId,
      ...scope,
      now,
      limit: MAX_VIEW_SUGGESTIONS,
    });
    if (cached.length) {
      return this.withActions(userId, cached);
    }

    const costDate = await this.budget.reserve(userId);
    if (!costDate) {
      return [];
    }
    const generation = await this.requestGeneration({ userId, scope });
    if (generation.outcome === 'FAILED') {
      // Con costo conocido se ajusta la reserva; sin consumo conocido se libera.
      await this.budget.settle({
        costDate,
        actualCostUsd: generation.knownCostUsd ?? 0,
      });
      if (generation.knownCostUsd === null) {
        await this.budget.releaseDailyCall(userId);
      }
      return [];
    }
    await this.budget.settle({
      costDate,
      actualCostUsd: generation.generated.costUsd,
    });
    return this.persist({
      userId,
      scope,
      candidates: generation.generated.suggestions,
      model: {
        provider: generation.generated.provider,
        model: generation.generated.model,
      },
      now,
    });
  }

  async dismiss({
    userId,
    suggestionId,
  }: {
    userId: string;
    suggestionId: string;
  }): Promise<void> {
    const suggestion = await this.suggestions.findOwned({
      userId,
      suggestionId,
    });
    if (!suggestion) {
      throw new NotFoundException('Sugerencia no encontrada');
    }
    if (suggestion.status === 'DISMISSED') {
      return;
    }
    const dismissed = await this.suggestions.dismiss({ userId, suggestionId });
    if (!dismissed) {
      throw new NotFoundException('Sugerencia no encontrada');
    }
    await this.cancelAction(userId, suggestion.actionId);
  }

  private async requestGeneration({
    userId,
    scope,
  }: {
    userId: string;
    scope: ViewSuggestionScope;
  }): Promise<GenerationAttempt> {
    try {
      return {
        outcome: 'GENERATED',
        generated: await this.generator.generate({ userId, ...scope }),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(`View suggestion generation failed: ${message}`);
      return {
        outcome: 'FAILED',
        knownCostUsd:
          error instanceof StructuredInferenceOutputError
            ? error.costUsd
            : null,
      };
    }
  }

  private async persist({
    userId,
    scope,
    candidates,
    model,
    now,
  }: {
    userId: string;
    scope: ViewSuggestionScope;
    candidates: GeneratedSuggestion[];
    /** Llamada que generó el lote; falta en las sugerencias sin modelo. */
    model?: AiActionModel;
    now: Date;
  }): Promise<ViewSuggestionView[]> {
    await this.expireCached({ userId, scope, now });
    const knownKeys = new Set(
      await this.suggestions.findKnownKeys({
        userId,
        ...scope,
        limit: MAX_TRACKED_DISMISSAL_KEYS,
      }),
    );
    const pending = this.selectNewSuggestions({ candidates, knownKeys });
    if (pending.length) {
      await this.storeSuggestions({
        userId,
        scope,
        pending,
        model,
        expiresAt: this.expiresAt(now),
      });
    }
    const active = await this.suggestions.findActive({
      userId,
      ...scope,
      now,
      limit: MAX_VIEW_SUGGESTIONS,
    });
    return this.withActions(userId, active);
  }

  /** Descarta las claves ya vistas y los repetidos del lote, y aplica el tope. */
  private selectNewSuggestions({
    candidates,
    knownKeys,
  }: {
    candidates: GeneratedSuggestion[];
    knownKeys: ReadonlySet<string>;
  }): PendingSuggestion[] {
    const takenKeys = new Set(knownKeys);
    const selected: PendingSuggestion[] = [];
    for (const candidate of candidates) {
      if (selected.length >= MAX_VIEW_SUGGESTIONS) {
        break;
      }
      const suggestionKey = viewSuggestionKey(candidate.label);
      if (takenKeys.has(suggestionKey)) {
        continue;
      }
      takenKeys.add(suggestionKey);
      selected.push({ ...candidate, suggestionKey });
    }
    return selected;
  }

  /** Guarda el lote y deja la acción propuesta de cada fila nueva. */
  private async storeSuggestions({
    userId,
    scope,
    pending,
    model,
    expiresAt,
  }: {
    userId: string;
    scope: ViewSuggestionScope;
    pending: PendingSuggestion[];
    /** Llamada que generó el lote; falta en las sugerencias sin modelo. */
    model?: AiActionModel;
    expiresAt: Date;
  }): Promise<void> {
    const created = await this.suggestions.createMany({
      userId,
      ...scope,
      suggestions: pending.map(({ suggestionKey, label, prompt }) => ({
        suggestionKey,
        label,
        prompt,
      })),
      expiresAt,
    });
    const candidateByKey = new Map(
      pending.map((candidate) => [candidate.suggestionKey, candidate]),
    );
    for (const suggestion of created) {
      const candidate = candidateByKey.get(suggestion.suggestionKey);
      if (!candidate) {
        continue;
      }
      const actionId = await this.proposeAction({
        userId,
        suggestionId: suggestion.id,
        action: candidate.action,
        model,
      });
      if (actionId) {
        await this.suggestions.setActionId({
          userId,
          suggestionId: suggestion.id,
          actionId,
        });
      }
    }
  }

  private expiresAt(now: Date): Date {
    return new Date(
      now.getTime() +
        this.config.get('AI_VIEW_SUGGESTION_TTL_MINUTES', { infer: true }) *
          MINUTE_MS,
    );
  }

  private async proposeAction({
    userId,
    suggestionId,
    action,
    model,
  }: {
    userId: string;
    suggestionId: string;
    action: GeneratedSuggestionAction | undefined;
    /** Llamada que propuso los argumentos; falta sin modelo. */
    model?: AiActionModel;
  }): Promise<string | null> {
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
        `Discarded suggestion action ${action.actionType}: not a confirmable write capability`,
      );
      return null;
    }
    try {
      this.capabilities.validateInput(descriptor.id, action.arguments);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(
        `Discarded suggestion action ${action.actionType}: ${message}`,
      );
      return null;
    }
    const proposal = await this.actions.proposeFromSuggestion({
      ctx: {
        userId,
        invocationId: randomUUID(),
        correlationId: suggestionId,
      },
      capability: descriptor,
      rawArguments: action.arguments,
      suggestionId,
      model,
    });
    return proposal.outcome === 'PENDING_CONFIRMATION'
      ? proposal.action.id
      : null;
  }

  private async expireCached({
    userId,
    scope,
    now,
  }: {
    userId: string;
    scope: ViewSuggestionScope;
    now: Date;
  }): Promise<void> {
    const expired = await this.suggestions.findExpiredActive({
      userId,
      ...scope,
      now,
    });
    if (!expired.length) {
      return;
    }
    for (const suggestion of expired) {
      await this.cancelAction(userId, suggestion.actionId);
    }
    await this.suggestions.deleteByIds({
      userId,
      suggestionIds: expired.map((suggestion) => suggestion.id),
    });
  }

  private async cancelAction(
    userId: string,
    actionId: string | null,
  ): Promise<void> {
    if (!actionId) {
      return;
    }
    try {
      await this.actions.cancel(userId, actionId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(
        `Could not cancel suggestion action ${actionId}: ${message}`,
      );
    }
  }

  private async withActions(
    userId: string,
    suggestions: StoredViewSuggestion[],
  ): Promise<ViewSuggestionView[]> {
    const actionById = await this.findActionById(userId, suggestions);
    return suggestions.map((suggestion) => {
      const action = suggestion.actionId
        ? actionById.get(suggestion.actionId)
        : undefined;
      return {
        id: suggestion.id,
        label: suggestion.label,
        prompt: suggestion.prompt,
        badge: null,
        action: action ? toActionView(action) : null,
      };
    });
  }

  private async findActionById(
    userId: string,
    suggestions: readonly StoredViewSuggestion[],
  ): Promise<Map<string, StoredViewSuggestionAction>> {
    const actionIds = suggestions.flatMap((suggestion) =>
      suggestion.actionId ? [suggestion.actionId] : [],
    );
    const actions = actionIds.length
      ? await this.suggestions.findActions({ userId, actionIds })
      : [];
    return new Map(actions.map((action) => [action.id, action]));
  }

  /**
   * Planificación no usa el modelo: las sugerencias salen de los presupuestos
   * reales. Igual se guardan las filas nuevas para que cada una tenga su id y se
   * pueda descartar; el texto y el badge se derivan del dato vigente al leer.
   */
  private async resolveBudgetSuggestions({
    userId,
    scope,
  }: {
    userId: string;
    scope: ViewSuggestionScope;
  }): Promise<ViewSuggestionView[]> {
    const now = new Date();
    await this.expireCached({ userId, scope, now });
    const planned = await this.budgetPlanner.plan(userId);
    if (!planned.length) {
      return [];
    }
    await this.dropStale({ userId, scope, planned, now });
    await this.storeSuggestions({
      userId,
      scope,
      pending: planned.map((suggestion) => ({
        suggestionKey: suggestion.suggestionKey,
        label: suggestion.label,
        prompt: suggestion.prompt,
        action: suggestion.action,
      })),
      expiresAt: new Date(now.getTime() + PLANNED_SUGGESTION_TTL_MS),
    });
    const active = await this.suggestions.findActive({
      userId,
      ...scope,
      now,
      limit: MAX_VIEW_SUGGESTIONS,
    });
    const withActionIds = await this.attachPlannedActions({
      userId,
      active,
      planned,
    });
    return this.withPlannedData({ userId, active: withActionIds, planned });
  }

  /**
   * Una fila activa que se guardó sin propuesta (o cuya propuesta no llegó a
   * crearse) recibe la suya en la siguiente lectura: el chip dura 24 h y no
   * debe quedarse sin acción hasta que la fila venza o se descarte.
   */
  private async attachPlannedActions({
    userId,
    active,
    planned,
  }: {
    userId: string;
    active: readonly StoredViewSuggestion[];
    planned: PlannedBudgetSuggestion[];
  }): Promise<StoredViewSuggestion[]> {
    const plannedByKey = new Map(
      planned.map((suggestion) => [suggestion.suggestionKey, suggestion]),
    );
    const withActionIds: StoredViewSuggestion[] = [];
    for (const suggestion of active) {
      const action = suggestion.actionId
        ? undefined
        : plannedByKey.get(suggestion.suggestionKey)?.action;
      const actionId =
        action &&
        (await this.proposeAction({
          userId,
          suggestionId: suggestion.id,
          action,
        }));
      if (!actionId) {
        withActionIds.push(suggestion);
        continue;
      }
      await this.suggestions.setActionId({
        userId,
        suggestionId: suggestion.id,
        actionId,
      });
      withActionIds.push({ ...suggestion, actionId });
    }
    return withActionIds;
  }

  /** Borra las filas activas que ya no corresponden a un presupuesto en alerta. */
  private async dropStale({
    userId,
    scope,
    planned,
    now,
  }: {
    userId: string;
    scope: ViewSuggestionScope;
    planned: PlannedBudgetSuggestion[];
    now: Date;
  }): Promise<void> {
    const plannedKeys = new Set(planned.map((item) => item.suggestionKey));
    const active = await this.suggestions.findActive({
      userId,
      ...scope,
      now,
      limit: MAX_TRACKED_DISMISSAL_KEYS,
    });
    const stale = active.filter(
      (suggestion) => !plannedKeys.has(suggestion.suggestionKey),
    );
    if (!stale.length) {
      return;
    }
    for (const suggestion of stale) {
      await this.cancelAction(userId, suggestion.actionId);
    }
    await this.suggestions.deleteByIds({
      userId,
      suggestionIds: stale.map((suggestion) => suggestion.id),
    });
  }

  private async withPlannedData({
    userId,
    active,
    planned,
  }: {
    userId: string;
    active: StoredViewSuggestion[];
    planned: PlannedBudgetSuggestion[];
  }): Promise<ViewSuggestionView[]> {
    const actionById = await this.findActionById(userId, active);
    const plannedByKey = new Map(
      planned.map((suggestion) => [suggestion.suggestionKey, suggestion]),
    );
    return active.flatMap((suggestion) => {
      const current = plannedByKey.get(suggestion.suggestionKey);
      if (!current) {
        return [];
      }
      const action = suggestion.actionId
        ? actionById.get(suggestion.actionId)
        : undefined;
      return [
        {
          id: suggestion.id,
          label: current.label,
          prompt: current.prompt,
          badge: current.badge,
          action: action ? toActionView(action) : null,
        },
      ];
    });
  }
}

const BUDGET_VIEW_ROUTE = '/finance/planning';

/**
 * Las filas de Planificación duran más que la caché del modelo porque su texto
 * y su badge se derivan del presupuesto vigente en cada lectura.
 */
const PLANNED_SUGGESTION_TTL_MS = DAY_MS;

/** Planificación muestra presupuestos; el badge es de esa vista o de su hoja. */
function isBudgetView(scope: ViewSuggestionScope): boolean {
  return scope.route === BUDGET_VIEW_ROUTE;
}
