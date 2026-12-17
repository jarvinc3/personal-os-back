import {
  defineAiAction,
  maskEmailPii,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import type { PrismaService } from '@personal-os/database';
import { z } from 'zod';
import { intelligenceActionInput } from '../capabilities/ai-action-input';
import { runIntelligenceAction } from '../capabilities/ai-capability-errors';
import { toJsonObject } from '../capabilities/ai-capability-json';
import { AI_MODULE_SLUG } from '../capabilities/ai-module-availability';
import type { AiSignalsService } from './ai-signals.service';
import {
  readEmailHolderIdentity,
  type EmailHolderIdentity,
} from '../email/email-holder-identity';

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
  {
    includeEvidence,
    holderNames = [],
    holderEmails = [],
  }: {
    includeEvidence: boolean;
    holderNames?: readonly string[];
    holderEmails?: readonly string[];
  },
): JsonObject {
  return toJsonObject({
    id: signal.id,
    type: signal.type,
    domain: signal.domain,
    status: signal.status,
    sourceType: signal.sourceType,
    sourceId: signal.sourceId,
    payload: maskedSignalPayload(signal.payload, {
      holderNames,
      holderEmails,
    }),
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

function maskedSignalPayload(
  payload: unknown,
  identity: EmailHolderIdentity,
): unknown {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return payload;
  }
  const record = payload as Record<string, unknown>;
  if (typeof record.emailSubject !== 'string') {
    return payload;
  }
  return {
    ...record,
    emailSubject: maskEmailPii({
      text: record.emailSubject,
      holderNames: identity.holderNames,
      holderEmails: identity.holderEmails,
    }),
  };
}

export function signalListDefinition({
  signals,
  prisma,
}: {
  signals: AiSignalsService;
  prisma: PrismaService;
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
    handler: (ctx) => executeSignalList({ signals, prisma, ctx }),
  });
}

export function signalGetDefinition({
  signals,
  prisma,
}: {
  signals: AiSignalsService;
  prisma: PrismaService;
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
    handler: (ctx, args) => executeSignalGet({ signals, prisma, ctx, args }),
  });
}

async function executeSignalList({
  signals,
  prisma,
  ctx,
}: {
  signals: AiSignalsService;
  prisma: PrismaService;
  ctx: AiExecutionContext;
}): Promise<JsonObject> {
  const [result, identity] = await Promise.all([
    runIntelligenceAction({
      run: () => signals.listForUser(ctx.userId),
    }),
    readEmailHolderIdentity(prisma, ctx.userId),
  ]);
  return toJsonObject({
    signals: result.data.map((signal) =>
      signalView(signal, { includeEvidence: false, ...identity }),
    ),
  });
}

async function executeSignalGet({
  signals,
  prisma,
  ctx,
  args,
}: {
  signals: AiSignalsService;
  prisma: PrismaService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = GET_INPUT.parse(args);
  const [signal, identity] = await Promise.all([
    runIntelligenceAction({
      notFoundCode: 'SIGNAL_NOT_FOUND',
      run: () => signals.getForUser(ctx.userId, input.signalId),
    }),
    readEmailHolderIdentity(prisma, ctx.userId),
  ]);
  return signalView(signal, { includeEvidence: true, ...identity });
}
