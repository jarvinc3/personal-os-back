import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AI_CAPABILITY_REGISTRY,
  AiCapabilityError,
  type AiCapabilityErrorCode,
  type AiCapabilityRegistryPort,
  type JsonValue,
} from '@personal-os/contracts';
import { randomUUID } from 'node:crypto';
import {
  parseBudgetUsage,
  planBudgetSuggestions,
  type PlannedBudgetSuggestion,
} from './budget-view-suggestions';

const BUDGET_OVERVIEW_CAPABILITY = 'finance_budget_overview';

/** Finance apagado o sin la capacidad: la vista queda sin badges, sin error. */
const EXPECTED_ABSENCE_CODES: ReadonlySet<AiCapabilityErrorCode> = new Set([
  'CAPABILITY_UNAVAILABLE',
  'CAPABILITY_NOT_FOUND',
]);

/**
 * Sugerencias de Planificación con datos reales: lee los presupuestos por la
 * capacidad pública del agente, sin importar el módulo de Finanzas y sin gastar
 * modelo. Solo la ausencia del módulo deja la lista vacía; un fallo de verdad se
 * propaga para no esconderlo detrás de una vista sin sugerencias.
 */
@Injectable()
export class BudgetViewSuggestionPlanner {
  private readonly logger = new Logger(BudgetViewSuggestionPlanner.name);

  constructor(
    @Inject(AI_CAPABILITY_REGISTRY)
    private readonly capabilities: AiCapabilityRegistryPort,
  ) {}

  async plan(userId: string): Promise<PlannedBudgetSuggestion[]> {
    const overview = await this.readOverview(userId);
    if (!overview) {
      return [];
    }
    return planBudgetSuggestions(parseBudgetUsage(overview));
  }

  private async readOverview(userId: string): Promise<JsonValue | null> {
    try {
      return await this.capabilities.execute(
        {
          userId,
          invocationId: randomUUID(),
          correlationId: 'view-suggestions',
        },
        BUDGET_OVERVIEW_CAPABILITY,
        {},
      );
    } catch (error) {
      if (!isExpectedAbsence(error)) {
        throw error;
      }
      this.logger.warn(`Sin sugerencias de presupuesto: ${error.code}`);
      return null;
    }
  }
}

function isExpectedAbsence(error: unknown): error is AiCapabilityError {
  return (
    error instanceof AiCapabilityError && EXPECTED_ABSENCE_CODES.has(error.code)
  );
}
