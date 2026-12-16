import {
  defineAiAction,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import { intelligenceActionInput } from '../capabilities/ai-action-input';
import { runIntelligenceAction } from '../capabilities/ai-capability-errors';
import { toJsonObject } from '../capabilities/ai-capability-json';
import { AI_MODULE_SLUG } from '../capabilities/ai-module-availability';
import type { AiSignalsService } from './ai-signals.service';

const LIST_INPUT = z.object({}).strict();

const GET_INPUT = z
  .object({
    signalId: z
      .string()
      .min(1)
      .max(512)
      .describe('Id de la señal, de ai_signal_list.'),
  })
  .strict();

type SignalRow = Awaited<
  ReturnType<AiSignalsService['listForUser']>
>['data'][number];

/** Una señal con lo mínimo para revisarla: sin clave de correlación ni extracto crudo. */
export function signalView(
  signal: SignalRow,
  { includeEvidence }: { includeEvidence: boolean },
): JsonObject {
  return toJsonObject({
    id: signal.id,
    type: signal.type,
    domain: signal.domain,
    status: signal.status,
    sourceType: signal.sourceType,
    sourceId: signal.sourceId,
    payload: signal.payload,
    occurredAt: signal.occurredAt,
    detectedAt: signal.detectedAt,
    confidence: signal.confidence,
    ...(includeEvidence
      ? {
          evidence: signal.evidence.map((row) => ({
            sourceType: row.sourceType,
            createdAt: row.createdAt,
          })),
        }
      : {}),
  });
}

export function signalListDefinition({
  signals,
}: {
  signals: AiSignalsService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_signal_list',
    title: 'Consultar tus señales',
    description:
      'Lista hasta 50 señales recientes propias con su tipo, estado, confianza y datos mínimos. Las que vienen de correos no incluyen el cuerpo ni datos crudos de otros usuarios.',
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(LIST_INPUT),
    outputSchema: { type: 'object' },
    effect: 'READ',
    handler: (ctx) => executeSignalList({ signals, ctx }),
  });
}

export function signalGetDefinition({
  signals,
}: {
  signals: AiSignalsService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_signal_get',
    title: 'Consultar una señal',
    description:
      'Lee una señal propia por su id con sus datos mínimos y su evidencia sin extracto crudo. Una señal ajena o inexistente responde como no encontrada.',
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(GET_INPUT),
    outputSchema: { type: 'object' },
    effect: 'READ',
    handler: (ctx, args) => executeSignalGet({ signals, ctx, args }),
  });
}

async function executeSignalList({
  signals,
  ctx,
}: {
  signals: AiSignalsService;
  ctx: AiExecutionContext;
}): Promise<JsonObject> {
  const result = await runIntelligenceAction({
    run: () => signals.listForUser(ctx.userId),
  });
  return toJsonObject({
    signals: result.data.map((signal) =>
      signalView(signal, { includeEvidence: false }),
    ),
  });
}

async function executeSignalGet({
  signals,
  ctx,
  args,
}: {
  signals: AiSignalsService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = GET_INPUT.parse(args);
  const signal = await runIntelligenceAction({
    notFoundCode: 'SIGNAL_NOT_FOUND',
    run: () => signals.getForUser(ctx.userId, input.signalId),
  });
  return signalView(signal, { includeEvidence: true });
}
