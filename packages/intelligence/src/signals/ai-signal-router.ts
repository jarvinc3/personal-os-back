import { Injectable, Logger, Optional } from '@nestjs/common';
import type {
  JsonObject,
  RoutedSignal,
  SignalConsumer,
} from '@personal-os/contracts';
import { PrismaService } from '@personal-os/database';
import { EmailProductProposalsService } from '../email/email-product-proposals.service';
import { AiProactiveService } from '../proactive/ai-proactive.service';
import { AiSignalConsumerRegistry } from './ai-signal-consumer.registry';
import { AiSignalsService } from './ai-signals.service';

type SignalRoute = { signalId: string; userId: string };

export type AiSignalConsumeResult = Awaited<
  ReturnType<SignalConsumer['consume']>
>;

export type AiSignalRouteResult =
  | { routed: false }
  | {
      routed: true;
      outcome: AiSignalConsumeResult['outcome'];
      reason: string | null;
      domainReferences: AiSignalConsumeResult['domainReferences'];
    };

/**
 * Entrega una señal `ROUTED` a su consumidor y registra el resultado. Lo
 * comparten el worker de BullMQ y el replay administrativo para que ambos
 * caminos pasen por las mismas reglas de idempotencia y revisión.
 */
@Injectable()
export class AiSignalRouter {
  private readonly logger = new Logger(AiSignalRouter.name);

  // eslint-disable-next-line max-params -- El router comparte la detección de propuestas con el worker y el replay.
  constructor(
    private readonly prisma: PrismaService,
    private readonly consumers: AiSignalConsumerRegistry,
    private readonly signals: AiSignalsService,
    private readonly proactive: AiProactiveService,
    @Optional()
    private readonly proposals?: EmailProductProposalsService,
  ) {}

  async route({ signalId, userId }: SignalRoute): Promise<AiSignalRouteResult> {
    const row = await this.prisma.aiSignal.findFirst({
      where: { id: signalId, userId },
    });
    if (!row || row.status !== 'ROUTED') {
      return { routed: false };
    }
    const consumer = this.consumers.get(row.domain);
    const signal: RoutedSignal = {
      signalId: row.id,
      userId: row.userId,
      signalType: row.type,
      schemaVersion: 1,
      occurredAt: row.occurredAt.toISOString(),
      sourceType: row.sourceType,
      sourceId: row.sourceId,
      // Prisma devuelve el payload como JsonValue; el contrato de la señal usa JsonObject.
      payload: row.payload as JsonObject,
    };
    const consumption = await consumer.consume(signal);
    await this.signals.recordConsumerOutcome(row.userId, row.id, consumption);
    await this.detectProductProposals({ row, consumption });
    // La proactividad mira la señal ya consumida: su relevancia depende del
    // resultado que dejó el consumidor del dominio. Un fallo suyo no invalida
    // el consumo ya registrado.
    try {
      await this.proactive.consider({
        userId: row.userId,
        signalId: row.id,
      });
    } catch (error) {
      this.logger.warn(
        {
          signalId: row.id,
          userId: row.userId,
          error: error instanceof Error ? error.message : String(error),
        },
        'Proactive suggestion failed after signal routing',
      );
    }
    this.logger.debug(`Routed signal ${row.id}: ${consumption.outcome}`);
    return {
      routed: true,
      outcome: consumption.outcome,
      reason: consumption.reason ?? null,
      domainReferences: consumption.domainReferences,
    };
  }

  /**
   * La propuesta se apoya en el resultado que Finance ya dejó en la señal. Un
   * fallo aquí no invalida el routing ni lo vuelve a ejecutar.
   */
  private async detectProductProposals({
    row,
    consumption,
  }: {
    row: {
      domain: string;
      sourceType: string;
      sourceId: string;
      userId: string;
    };
    consumption: AiSignalConsumeResult;
  }): Promise<void> {
    if (
      !this.proposals ||
      row.domain !== 'FINANCE' ||
      row.sourceType !== 'EMAIL_MESSAGE' ||
      consumption.outcome !== 'REVIEW_REQUIRED'
    ) {
      return;
    }
    try {
      await this.proposals.discoverForMessage(row.userId, row.sourceId);
    } catch (error) {
      this.logger.warn(
        {
          userId: row.userId,
          sourceId: row.sourceId,
          error: error instanceof Error ? error.message : String(error),
        },
        'Email product proposal detection failed after signal routing',
      );
    }
  }
}
