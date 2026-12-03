import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AI_CAPABILITY_REGISTRY,
  AiCapabilityError,
  type AiCapabilityRegistryPort,
} from '@personal-os/contracts';
import { randomUUID } from 'node:crypto';
import {
  planBudgetSuggestions,
  readBudgetUsage,
  type PlannedBudgetSuggestion,
} from './budget-view-suggestions';

const BUDGET_OVERVIEW_CAPABILITY = 'finance_budget_overview';

/**
 * Sugerencias de Planificación con datos reales: lee los presupuestos por la
 * capacidad pública del agente, sin importar el módulo de Finanzas y sin gastar
 * modelo. Un fallo de la capacidad deja la vista sin sugerencias, nunca en error.
 */
@Injectable()
export class BudgetViewSuggestionPlanner {
  private readonly logger = new Logger(BudgetViewSuggestionPlanner.name);

  constructor(
    @Inject(AI_CAPABILITY_REGISTRY)
    private readonly capabilities: AiCapabilityRegistryPort,
  ) {}

  async plan(userId: string): Promise<PlannedBudgetSuggestion[]> {
    let overview: unknown;
    try {
      overview = await this.capabilities.execute(
        {
          userId,
          invocationId: randomUUID(),
          correlationId: 'view-suggestions',
        },
        BUDGET_OVERVIEW_CAPABILITY,
        {},
      );
    } catch (error) {
      this.logBudgetFailure(error);
      return [];
    }
    const usage = readBudgetUsage(overview);
    return usage ? planBudgetSuggestions(usage) : [];
  }

  private logBudgetFailure(error: unknown): void {
    const code =
      error instanceof AiCapabilityError ? error.code : 'UNKNOWN_ERROR';
    this.logger.warn(`Sin sugerencias de presupuesto: ${code}`);
  }
}
