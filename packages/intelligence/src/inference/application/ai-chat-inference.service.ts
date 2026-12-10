import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import type { AiConversationInferenceContext } from '@personal-os/contracts';
import { PrismaService } from '@personal-os/database';
import { createHmac } from 'node:crypto';
import { globalCostStatus, startOfUtcDay, utcDayKey } from '../inference-cost';
import {
  inferenceCostUsd,
  markUnknownModelPriceWarned,
  unknownModelPriceMessage,
} from '../inference-pricing';
import { aiDailyCostLimitError } from './ai-daily-cost-limit';

const CHAT_SOURCE_TYPE = 'AI_CONVERSATION';
const CHAT_PROMPT_VERSION = 'agent-chat-v1';
const CHAT_SCHEMA_VERSION = 'agent-tools-v1';
const RETENTION_DAYS = 90;
const FINGERPRINT_VERSION = 'v1';
const FINGERPRINT_PURPOSE = 'personal-os:ai-inference:fingerprint:v1';

/** Códigos que el chat guarda cuando una llamada al modelo no termina. */
export const AI_CHAT_INFERENCE_ERROR = {
  PROVIDER_FAILURE: 'PROVIDER_FAILURE',
  CLIENT_ABORTED: 'CLIENT_ABORTED',
} as const;

export type AiChatInferenceErrorCode =
  (typeof AI_CHAT_INFERENCE_ERROR)[keyof typeof AI_CHAT_INFERENCE_ERROR];

type ChatUsage = {
  inputTokens?: number;
  outputTokens?: number;
};

type RecordSuccessInput = {
  context?: AiConversationInferenceContext;
  provider: string;
  model: string;
  usage?: ChatUsage;
  fallbackCount: number;
  latencyMs: number;
};

type RecordFailureInput = {
  context?: AiConversationInferenceContext;
  errorCode: AiChatInferenceErrorCode;
  latencyMs: number;
};

type TelemetryRow = {
  context: AiConversationInferenceContext;
  provider: string;
  model: string;
  status: 'SUCCEEDED' | 'FAILED';
  errorCode?: AiChatInferenceErrorCode;
  fallbackCount: number;
  latencyMs: number;
  usage?: ChatUsage;
};

function addDays(date: Date, days: number): Date {
  const expiresAt = new Date(date);
  expiresAt.setUTCDate(expiresAt.getUTCDate() + days);
  return expiresAt;
}

/**
 * Mide y cobra cada llamada al modelo del chat. Una fila en `ai_inferences`
 * deja el uso, el modelo, el proveedor, la conversación y el costo; el costo
 * suma al freno global diario de `ai_email_daily_costs`. La pareja
 * `turnKey`/`callKey` evita registrar y cobrar dos veces el mismo turno.
 */
@Injectable()
export class AiChatInferenceService {
  private readonly logger = new Logger(AiChatInferenceService.name);
  private readonly telemetryKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.telemetryKey = createHmac(
      'sha256',
      config.getOrThrow('DATA_ENCRYPTION_KEY', { infer: true }),
    )
      .update(FINGERPRINT_PURPOSE)
      .digest();
  }

  /** Bloquea el turno cuando el gasto del día ya alcanzó el tope global. */
  async assertCanSpend(): Promise<void> {
    const dailyCost = await this.prisma.aiEmailDailyCost.findUnique({
      where: { date: startOfUtcDay(new Date()) },
      select: { costUsd: true },
    });
    if (!dailyCost) {
      return;
    }
    if (globalCostStatus({ costUsd: Number(dailyCost.costUsd) }) === 'PAUSED') {
      throw aiDailyCostLimitError();
    }
  }

  /** El proveedor informó tokens: se cobra el costo calculado con su tarifa. */
  async recordSuccess({
    context,
    provider,
    model,
    usage,
    fallbackCount,
    latencyMs,
  }: RecordSuccessInput): Promise<void> {
    if (!context) {
      return;
    }
    await this.writeTelemetry({
      context,
      provider,
      model,
      status: 'SUCCEEDED',
      fallbackCount,
      latencyMs,
      usage,
    });
  }

  /** Un intento fallido no trae uso: se registra sin costo, no con una estimación. */
  async recordFailure({
    context,
    errorCode,
    latencyMs,
  }: RecordFailureInput): Promise<void> {
    if (!context) {
      return;
    }
    await this.writeTelemetry({
      context,
      provider: 'none',
      model: 'none',
      status: 'FAILED',
      errorCode,
      fallbackCount: 0,
      latencyMs,
    });
  }

  private async writeTelemetry(row: TelemetryRow): Promise<void> {
    const inputFingerprint = this.fingerprint(row.context);
    const costUsd = this.knownCostUsd({ model: row.model, usage: row.usage });
    try {
      await this.prisma.$transaction(async (transaction) => {
        // El mismo turno se serializa entre réplicas: un reintento que llega
        // mientras el anterior sigue vivo espera y encuentra la fila escrita.
        await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${inputFingerprint})::bigint)`;
        const alreadyMeasured = await transaction.aiInference.findFirst({
          where: {
            userId: row.context.userId,
            task: row.context.task,
            inputFingerprint,
          },
          select: { id: true },
        });
        if (alreadyMeasured) {
          return;
        }
        const createdAt = new Date();
        await transaction.aiInference.create({
          data: {
            userId: row.context.userId,
            task: row.context.task,
            sourceType: CHAT_SOURCE_TYPE,
            sourceId: row.context.conversationId,
            provider: row.provider,
            model: row.model,
            promptVersion: CHAT_PROMPT_VERSION,
            schemaVersion: CHAT_SCHEMA_VERSION,
            inputFingerprint,
            fingerprintVersion: FINGERPRINT_VERSION,
            status: row.status,
            errorCode: row.errorCode,
            fallbackCount: row.fallbackCount,
            latencyMs: row.latencyMs,
            inputTokens: row.usage?.inputTokens,
            outputTokens: row.usage?.outputTokens,
            costUsd,
            createdAt,
            expiresAt: addDays(createdAt, RETENTION_DAYS),
          },
        });
        if (costUsd !== undefined && costUsd > 0) {
          await this.addDailyCost(transaction, costUsd);
        }
      });
    } catch {
      this.logger.warn('AI chat inference telemetry write failed');
    }
  }

  /**
   * Costo del turno, o undefined cuando el proveedor no informó tokens o el
   * modelo configurado no tiene tarifa publicada. Nunca se estima.
   */
  private knownCostUsd({
    model,
    usage,
  }: {
    model: string;
    usage?: ChatUsage;
  }): number | undefined {
    if (usage?.inputTokens == null || usage.outputTokens == null) {
      return undefined;
    }
    const costUsd = inferenceCostUsd({
      model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
    });
    if (costUsd === null) {
      if (markUnknownModelPriceWarned(model)) {
        this.logger.warn(unknownModelPriceMessage(model));
      }
      return undefined;
    }
    return Number(costUsd.toFixed(6));
  }

  private fingerprint(context: AiConversationInferenceContext): string {
    return createHmac('sha256', this.telemetryKey)
      .update(
        JSON.stringify({
          userId: context.userId,
          conversationId: context.conversationId,
          task: context.task,
          turnKey: context.turnKey,
          callKey: context.callKey,
        }),
      )
      .digest('hex');
  }

  /**
   * Suma el costo con un INSERT ... ON CONFLICT: dos llamadas concurrentes del
   * mismo día no necesitan leer antes de escribir.
   */
  private async addDailyCost(
    transaction: Pick<PrismaService, '$executeRaw'>,
    costUsd: number,
  ): Promise<void> {
    await transaction.$executeRaw`
      INSERT INTO ai_email_daily_costs (date, cost_usd)
      VALUES (${utcDayKey(new Date())}::date, ${costUsd}::numeric)
      ON CONFLICT (date) DO UPDATE
        SET cost_usd = ai_email_daily_costs.cost_usd + EXCLUDED.cost_usd,
            updated_at = now()
    `;
  }
}
