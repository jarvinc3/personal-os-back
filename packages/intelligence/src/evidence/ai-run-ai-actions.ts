import {
  defineAiAction,
  type AiActionPreview,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import { intelligenceActionInput } from '../capabilities/ai-action-input';
import { runIntelligenceAction } from '../capabilities/ai-capability-errors';
import { toJsonObject } from '../capabilities/ai-capability-json';
import { intelligencePreview } from '../capabilities/ai-capability-preview';
import { AI_MODULE_SLUG } from '../capabilities/ai-module-availability';
import type { AiEvidenceService } from './ai-evidence.service';
import { analysisRunView } from './ai-evidence-views';

const EMPTY_INPUT = z.object({}).strict();

const COMPARE_INPUT = z
  .object({
    firstRunId: z
      .string()
      .min(1)
      .describe('Id de la primera corrida, de ai_run_list.'),
    secondRunId: z
      .string()
      .min(1)
      .describe('Id de la segunda corrida, distinta de la primera.'),
  })
  .strict();

export function runListDefinition({
  evidence,
}: {
  evidence: AiEvidenceService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_run_list',
    title: 'Consultar las corridas de evaluación',
    description:
      'Lista las últimas 50 corridas de evaluación propias con sus versiones, marcas de agua y métricas. No crea acciones pendientes.',
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(EMPTY_INPUT),
    outputSchema: { type: 'object' },
    effect: 'READ',
    handler: (ctx) => executeRunList({ evidence, ctx }),
  });
}

export function runEvaluateDefinition({
  evidence,
}: {
  evidence: AiEvidenceService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_run_evaluate',
    title: 'Evaluar las corridas del agente',
    description:
      'Crea una corrida EVALUATE sobre el conjunto HOLDOUT con la evidencia actual y calcula sus métricas. Puede consumir presupuesto de IA: sigue ai.confirmBeforeActions y el freno diario. No se deshace.',
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(EMPTY_INPUT),
    outputSchema: { type: 'object' },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: 'USER_PREFERENCE',
    undoOffered: false,
    handler: (ctx) => executeRunEvaluate({ evidence, ctx }),
    preview: () => Promise.resolve(previewRunEvaluate()),
  });
}

export function runCompareDefinition({
  evidence,
}: {
  evidence: AiEvidenceService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_run_compare',
    title: 'Comparar dos corridas de evaluación',
    description:
      'Compara dos corridas propias y dice si son comparables y cuánto cambian sus métricas. Puede consumir presupuesto de IA: sigue ai.confirmBeforeActions y el freno diario. No se deshace.',
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(COMPARE_INPUT),
    outputSchema: { type: 'object' },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: 'USER_PREFERENCE',
    undoOffered: false,
    handler: (ctx, args) => executeRunCompare({ evidence, ctx, args }),
    preview: (ctx, args) => previewRunCompare({ evidence, ctx, args }),
  });
}

async function executeRunList({
  evidence,
  ctx,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
}): Promise<JsonObject> {
  const runs = await runIntelligenceAction({
    run: () => evidence.listRuns(ctx.userId),
  });
  return toJsonObject({ runs: runs.map(analysisRunView) });
}

async function executeRunEvaluate({
  evidence,
  ctx,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
}): Promise<JsonObject> {
  const run = await runIntelligenceAction({
    run: () => evidence.evaluateHoldout(ctx.userId),
  });
  return analysisRunView(run);
}

async function executeRunCompare({
  evidence,
  ctx,
  args,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = COMPARE_INPUT.parse(args);
  const result = await runIntelligenceAction({
    notFoundCode: 'ANALYSIS_RUN_NOT_FOUND',
    run: () =>
      evidence.compareRuns(ctx.userId, input.firstRunId, input.secondRunId),
  });
  return toJsonObject({
    comparable: result.comparable,
    warning: result.warning,
    first: analysisRunView(result.first),
    second: analysisRunView(result.second),
    deltas: result.deltas,
  });
}

function previewRunEvaluate(): AiActionPreview {
  return intelligencePreview({
    summary:
      'Se creará una corrida EVALUATE sobre el conjunto HOLDOUT y se calcularán sus métricas',
    total: 1,
    examples: [
      {
        label: 'Evaluación HOLDOUT',
        detail: 'Crea una corrida nueva con la evidencia actual.',
      },
    ],
    warnings: [
      'Puede consumir presupuesto de IA; si el freno diario está agotado no se ejecuta.',
    ],
  });
}

async function previewRunCompare({
  evidence,
  ctx,
  args,
}: {
  evidence: AiEvidenceService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = COMPARE_INPUT.parse(args);
  const result = await runIntelligenceAction({
    notFoundCode: 'ANALYSIS_RUN_NOT_FOUND',
    run: () =>
      evidence.compareRuns(ctx.userId, input.firstRunId, input.secondRunId),
  });
  const runs = new Map([
    [result.first.id, result.first],
    [result.second.id, result.second],
  ]);
  const runExample = (runId: string) => {
    const run = runs.get(runId);
    return {
      label: `Corrida ${runId}`,
      detail: run ? `${run.mode} · ${run.status}` : 'Corrida de evaluación',
    };
  };
  return intelligencePreview({
    summary: result.comparable
      ? 'Se comparan dos corridas comparables y se calculan sus diferencias'
      : 'Se comparan dos corridas y se avisa que no son comparables',
    total: 2,
    examples: [runExample(input.firstRunId), runExample(input.secondRunId)],
    warnings: result.comparable
      ? []
      : [
          result.warning ??
            'Las corridas no son comparables por sus versiones o marcas de agua.',
        ],
  });
}
