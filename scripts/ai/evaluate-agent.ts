/**
 * Evaluación nocturna del agente: corre el conjunto de pedidos en español
 * contra un proveedor real y guarda el informe de herramienta y argumentos.
 *
 * No usa la base, no necesita la API levantada y no aplica ninguna escritura:
 * cada llamada al modelo ve las herramientas registradas y los datos del
 * escenario sintético del módulo. Las escrituras se califican por la propuesta.
 *
 *   GROQ_API_KEY=<clave> pnpm ai:eval
 *   GROQ_API_KEY=<clave> pnpm ai:eval -- --provider groq --model qwen/qwen3.8-27b
 *   pnpm ai:eval -- --against reports/ai-evaluation/2026-12-14T06-00-00.json
 */

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { JsonObject } from '@personal-os/contracts';
import {
  createFinanceEvaluationFacade,
  FinanceAiCapabilities,
  FinanceEmailProductAiCapabilities,
  FinanceSettingsAiCapabilities,
  type FinanceEvaluationPreviewData,
} from '@personal-os/finance';
import { UsersAiCapabilities } from '@personal-os/users';
import { NotificationsAiCapabilities } from '@personal-os/notifications';
import {
  AiEmailAiCapabilities,
  AiEvidenceAiCapabilities,
  AiKnowledgeAiCapabilities,
  AiMemoriesAiCapabilities,
  AiSignalsAiCapabilities,
} from '@personal-os/intelligence';
import {
  AI_EVALUATION_DATASET_VERSION,
  AI_TASK,
  AiService,
  EVALUATION_KNOWLEDGE_COUNTS,
  EVALUATION_MODULE_CONTEXT,
  EVALUATION_PREVIEW_INPUTS,
  EVALUATION_READ_RESULTS,
  EVALUATION_TONE,
  EVALUATION_USER_DEFAULTS,
  buildEvaluationReport,
  compareEvaluationReports,
  createAiProviderPool,
  createAiServiceEvaluationInference,
  createEvaluationPromptBuilder,
  evaluationCasesForModule,
  readAiTaskModels,
  renderEvaluationComparison,
  renderEvaluationReportMarkdown,
  runAgentEvaluation,
  toEvaluationDescriptors,
} from '@personal-os/intelligence';
import type {
  AiEvaluationReport,
  AiProviderId,
  AiTaskModels,
} from '@personal-os/intelligence';

const DEFAULT_OUT_DIR = 'reports/ai-evaluation';
const DEFAULT_PAUSE_MS = 2_000;
const PROVIDERS: readonly AiProviderId[] = ['groq', 'openRouter'];
/** Módulos con capacidades registradas que la evaluación puede medir. */
const EVALUATED_MODULES = ['finance', 'account', 'ai'] as const;

type ScriptOptions = {
  provider: AiProviderId | null;
  model: string | null;
  moduleSlug: string | null;
  limit: number | null;
  pauseMs: number;
  outDir: string;
  against: string | null;
};

function readOption(args: readonly string[], name: string): string | null {
  const index = args.indexOf(name);
  if (index === -1) {
    return null;
  }
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Falta el valor de ${name}`);
  }
  return value;
}

function readIntegerOption(
  args: readonly string[],
  name: string,
): number | null {
  const raw = readOption(args, name);
  if (raw === null) {
    return null;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} necesita un entero no negativo`);
  }
  return value;
}

function readProvider(args: readonly string[]): AiProviderId | null {
  const raw = readOption(args, '--provider');
  if (raw === null) {
    return null;
  }
  if (raw !== 'groq' && raw !== 'openrouter') {
    throw new Error('--provider acepta groq u openrouter');
  }
  return raw === 'groq' ? 'groq' : 'openRouter';
}

function parseOptions(argv: readonly string[]): ScriptOptions {
  const args = argv[0] === '--' ? argv.slice(1) : argv;
  return {
    provider: readProvider(args),
    model: readOption(args, '--model'),
    moduleSlug: readOption(args, '--module'),
    limit: readIntegerOption(args, '--limit'),
    pauseMs: readIntegerOption(args, '--pause-ms') ?? DEFAULT_PAUSE_MS,
    outDir: readOption(args, '--out') ?? DEFAULT_OUT_DIR,
    against: readOption(args, '--against'),
  };
}

/** Una variable con el marcador de ejemplo del repo no es una clave válida. */
function configuredKey(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && !value.startsWith('YOUR_') ? value : undefined;
}

/**
 * Con `--model` todas las tareas usan ese modelo: es la forma de comparar dos
 * modelos con el mismo conjunto sin tocar el entorno.
 */
function modelsForRun({
  model,
  configured,
}: {
  model: string | null;
  configured: AiTaskModels;
}): AiTaskModels {
  if (!model) {
    return configured;
  }
  const fixed = (tasks: Readonly<Record<string, string>>) =>
    Object.fromEntries(Object.keys(tasks).map((task) => [task, model]));
  return {
    ...configured,
    groq: fixed(configured.groq),
    openRouter: fixed(configured.openRouter),
    default: { groq: model, openRouter: model },
  };
}

function providerKeys({
  provider,
  options,
}: {
  provider: AiProviderId;
  options: ScriptOptions;
}): { groqApiKey?: string; openRouterApiKey?: string } {
  const restrict = options.provider ?? provider;
  return {
    groqApiKey:
      restrict === 'openRouter' ? undefined : configuredKey('GROQ_API_KEY'),
    openRouterApiKey:
      restrict === 'groq' ? undefined : configuredKey('OPENROUTER_API_KEY'),
  };
}

function reportFileName({
  generatedAt,
  provider,
  model,
}: {
  generatedAt: string;
  provider: AiProviderId | null;
  model: string | null;
}): string {
  const stamp = generatedAt.replace(/[:.]/g, '-');
  const providerLabel = provider ?? 'auto';
  const modelLabel = (model ?? 'tarea').replace(/[^a-zA-Z0-9.-]+/g, '-');
  return `${stamp}-${providerLabel}-${modelLabel}.json`;
}

/** Conteos de IA del escenario, sin base: la vista previa del borrado los lee. */
function knowledgeCounts() {
  const count = (value: number) => ({ count: () => Promise.resolve(value) });
  return {
    aiKnowledge: count(EVALUATION_KNOWLEDGE_COUNTS.knowledge),
    aiMemory: count(EVALUATION_KNOWLEDGE_COUNTS.memories),
    aiEmailMessage: count(EVALUATION_KNOWLEDGE_COUNTS.messages),
    aiConversation: count(EVALUATION_KNOWLEDGE_COUNTS.conversations),
    aiAction: count(EVALUATION_KNOWLEDGE_COUNTS.actions),
  };
}

/**
 * Las definiciones de todos los proveedores, con la fachada del escenario para
 * que la vista previa del lote 5 se calcule con el código real y sin base.
 */
function capabilityDefinitions() {
  const facade = createFinanceEvaluationFacade(
    EVALUATION_PREVIEW_INPUTS as unknown as FinanceEvaluationPreviewData,
  );
  return [
    ...new FinanceAiCapabilities(
      {} as never,
      {} as never,
      {} as never,
      facade,
    ).describe(),
    ...new FinanceEmailProductAiCapabilities(
      {} as never,
      {} as never,
    ).describe(),
    ...new FinanceSettingsAiCapabilities({} as never, {} as never).describe(),
    ...new UsersAiCapabilities({} as never).describe(),
    ...new NotificationsAiCapabilities({} as never).describe(),
    ...new AiKnowledgeAiCapabilities(
      knowledgeCounts() as never,
      {} as never,
      {} as never,
    ).describe(),
    ...new AiEmailAiCapabilities(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ).describe(),
    ...new AiEvidenceAiCapabilities({} as never, {} as never).describe(),
    ...new AiMemoriesAiCapabilities({} as never, {} as never).describe(),
    ...new AiSignalsAiCapabilities({} as never, {} as never).describe(),
  ];
}

/** La vista previa de cada acción, con el contexto fijo de la evaluación. */
function previewResults(definitions: ReturnType<typeof capabilityDefinitions>) {
  const ctx = {
    userId: 'ai-evaluation',
    invocationId: 'ai-evaluation',
    correlationId: 'ai-evaluation',
  };
  return Object.fromEntries(
    definitions
      .filter((definition) => definition.preview)
      .map((definition) => [
        definition.id,
        (args: JsonObject) => definition.preview!(ctx, args),
      ]),
  );
}

async function supportedProvider({
  options,
}: {
  options: ScriptOptions;
}): Promise<AiProviderId> {
  if (options.provider) {
    return options.provider;
  }
  const available = PROVIDERS.filter((provider) =>
    provider === 'groq'
      ? Boolean(configuredKey('GROQ_API_KEY'))
      : Boolean(configuredKey('OPENROUTER_API_KEY')),
  );
  if (available.length === 0) {
    throw new Error(
      'Configura GROQ_API_KEY o OPENROUTER_API_KEY para correr la evaluación',
    );
  }
  return available[0];
}

async function readReport(path: string): Promise<AiEvaluationReport> {
  return JSON.parse(await readFile(path, 'utf8')) as AiEvaluationReport;
}

async function writeReport({
  report,
  markdown,
  outDir,
  options,
  generatedAt,
}: {
  report: AiEvaluationReport;
  markdown: string;
  outDir: string;
  options: ScriptOptions;
  generatedAt: string;
}): Promise<string> {
  await mkdir(outDir, { recursive: true });
  const path = join(
    outDir,
    reportFileName({
      generatedAt,
      provider: options.provider,
      model: options.model,
    }),
  );
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  await writeFile(path.replace(/\.json$/, '.md'), `${markdown}\n`, 'utf8');
  return path;
}

/** El resumen también va al job de GitHub si corre ahí. */
async function publishSummary(markdown: string): Promise<void> {
  process.stdout.write(`${markdown}\n`);
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    await appendFile(summaryPath, `${markdown}\n`, 'utf8');
  }
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const provider = await supportedProvider({ options });
  const models = modelsForRun({
    model: options.model,
    configured: readAiTaskModels((key) => process.env[key]),
  });
  const pool = createAiProviderPool({
    ...providerKeys({ provider, options }),
    models,
  });
  if (pool.length === 0) {
    throw new Error(`No hay proveedor configurado para ${provider}`);
  }
  const inference = new AiService(pool);
  const cases = evaluationCasesForModule({
    moduleSlug: options.moduleSlug ?? undefined,
  }).slice(0, options.limit ?? undefined);
  if (cases.length === 0) {
    throw new Error('El conjunto de evaluación quedó vacío');
  }

  const definitions = capabilityDefinitions();
  const capabilities = toEvaluationDescriptors({ definitions });
  const generatedAt = new Date().toISOString();
  const outcomes = await runAgentEvaluation({
    cases,
    capabilities,
    enabledModuleSlugs: [...EVALUATED_MODULES],
    buildPrompt: createEvaluationPromptBuilder({
      moduleContexts: Object.fromEntries(
        EVALUATED_MODULES.map((moduleSlug) => [
          moduleSlug,
          moduleSlug === 'finance'
            ? EVALUATION_MODULE_CONTEXT
            : {
                available: true,
                timeZone: EVALUATION_USER_DEFAULTS.timezone,
                baseCurrency: EVALUATION_MODULE_CONTEXT.baseCurrency,
              },
        ]),
      ),
      userDefaults: EVALUATION_USER_DEFAULTS,
      tone: EVALUATION_TONE,
    }),
    infer: createAiServiceEvaluationInference({
      ai: inference,
      task: AI_TASK.CHAT,
    }),
    readResults: EVALUATION_READ_RESULTS,
    previews: previewResults(definitions),
    pauseMs: options.pauseMs,
  });

  const report = buildEvaluationReport({
    outcomes,
    datasetVersion: AI_EVALUATION_DATASET_VERSION,
    generatedAt,
    task: AI_TASK.CHAT,
    requestedProvider: options.provider,
    requestedModel: options.model,
    registeredTools: definitions.map((definition) => definition.id),
  });
  const markdown = renderEvaluationReportMarkdown(report);
  const path = await writeReport({
    report,
    markdown,
    outDir: options.outDir,
    options,
    generatedAt,
  });
  await publishSummary(markdown);
  process.stdout.write(`Informe guardado en ${path}\n`);

  if (options.against) {
    const base = await readReport(options.against);
    await publishSummary(
      renderEvaluationComparison({
        base,
        candidate: report,
        rows: compareEvaluationReports({ base, candidate: report }),
      }),
    );
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`La evaluación no corrió: ${message}\n`);
  process.exitCode = 1;
});
