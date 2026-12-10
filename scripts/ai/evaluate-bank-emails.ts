/**
 * Medición del clasificador de correos bancarios: pasa el conjunto anonimizado
 * por el mismo prompt y validador de producción y compara la etiqueta y cada
 * campo extraído. No toca la base ni escribe telemetría.
 *
 *   GROQ_API_KEY=<clave> pnpm ai:eval:banks
 *   pnpm ai:eval:banks -- --provider groq --model qwen/qwen3.8-27b
 *   pnpm ai:eval:banks -- --bank BHD --limit 4
 */

import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import type { PrismaService } from '@personal-os/database';
import {
  AI_TASK,
  AiInferenceGateway,
  AiProviderRateLimiter,
  BANK_EMAIL_EVALUATION_BANKS,
  BANK_EMAIL_EVALUATION_CASES,
  BANK_EMAIL_EVALUATION_DATASET_VERSION,
  assertBankEmailEvaluationCases,
  buildBankEmailEvaluationReport,
  createAiProviderPool,
  readAiTaskModels,
  renderBankEmailEvaluationMarkdown,
  runBankEmailEvaluation,
  type AiProviderId,
  type AiTaskModels,
  type BankEmailEvaluationBank,
} from '@personal-os/intelligence';

const DEFAULT_OUT_DIR = 'reports/bank-email-evaluation';
const DEFAULT_PAUSE_MS = 2_000;
const DEFAULT_SENDER_MAX_CHARS = 254;
const DEFAULT_SUBJECT_MAX_CHARS = 300;
const PROVIDERS: readonly AiProviderId[] = ['groq', 'openRouter'];

type ScriptOptions = {
  provider: AiProviderId | null;
  model: string | null;
  bank: BankEmailEvaluationBank | null;
  limit: number | null;
  pauseMs: number;
  outDir: string;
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

function readBank(args: readonly string[]): BankEmailEvaluationBank | null {
  const raw = readOption(args, '--bank');
  if (raw === null) {
    return null;
  }
  if (!BANK_EMAIL_EVALUATION_BANKS.includes(raw as BankEmailEvaluationBank)) {
    throw new Error(`--bank acepta ${BANK_EMAIL_EVALUATION_BANKS.join(', ')}`);
  }
  return raw as BankEmailEvaluationBank;
}

function parseOptions(argv: readonly string[]): ScriptOptions {
  const args = argv[0] === '--' ? argv.slice(1) : argv;
  return {
    provider: readProvider(args),
    model: readOption(args, '--model'),
    bank: readBank(args),
    limit: readIntegerOption(args, '--limit'),
    pauseMs: readIntegerOption(args, '--pause-ms') ?? DEFAULT_PAUSE_MS,
    outDir: readOption(args, '--out') ?? DEFAULT_OUT_DIR,
  };
}

function configuredKey(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && !value.startsWith('YOUR_') ? value : undefined;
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

function supportedProvider(options: ScriptOptions): AiProviderId {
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

function numericEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function reportFileName({
  generatedAt,
  provider,
  model,
}: {
  generatedAt: string;
  provider: AiProviderId;
  model: string | null;
}): string {
  const stamp = generatedAt.replace(/[:.]/g, '-');
  const modelLabel = (model ?? 'tarea').replace(/[^a-zA-Z0-9.-]+/g, '-');
  return `${stamp}-${provider}-${modelLabel}.json`;
}

/** El gateway real hace el parseo, la validación y el reintento de reparación. */
function evaluationGateway({
  provider,
  options,
  models,
}: {
  provider: AiProviderId;
  options: ScriptOptions;
  models: AiTaskModels;
}): AiInferenceGateway {
  const providers = createAiProviderPool({
    ...providerKeys({ provider, options }),
    models,
  });
  if (providers.length === 0) {
    throw new Error(`No hay proveedor configurado para ${provider}`);
  }
  const prisma = {
    aiInference: {
      create: async () => {
        throw new Error('La evaluación no escribe telemetría');
      },
    },
  } as unknown as PrismaService;
  const config = {
    getOrThrow: () => 'bank-email-evaluation-key-32-chars!!',
    get: () => undefined,
  } as unknown as ConfigService<Env, true>;
  const rateLimiter = {
    acquire: async () => true,
  } as unknown as AiProviderRateLimiter;
  return new AiInferenceGateway(providers, prisma, config, rateLimiter, models);
}

async function writeReport({
  report,
  markdown,
  outDir,
  generatedAt,
  provider,
  model,
}: {
  report: ReturnType<typeof buildBankEmailEvaluationReport>;
  markdown: string;
  outDir: string;
  generatedAt: string;
  provider: AiProviderId;
  model: string | null;
}): Promise<string> {
  await mkdir(outDir, { recursive: true });
  const path = join(outDir, reportFileName({ generatedAt, provider, model }));
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  await writeFile(path.replace(/\.json$/, '.md'), `${markdown}\n`, 'utf8');
  return path;
}

async function publishSummary(markdown: string): Promise<void> {
  process.stdout.write(`${markdown}\n`);
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    await appendFile(summaryPath, `${markdown}\n`, 'utf8');
  }
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const provider = supportedProvider(options);
  const configuredModels = readAiTaskModels((key) => process.env[key]);
  const models = modelsForRun({
    model: options.model,
    configured: configuredModels,
  });
  const cases = BANK_EMAIL_EVALUATION_CASES.filter(
    (evaluationCase) => !options.bank || evaluationCase.bank === options.bank,
  ).slice(0, options.limit ?? undefined);
  if (cases.length === 0) {
    throw new Error('El conjunto de evaluación quedó vacío');
  }
  assertBankEmailEvaluationCases(cases);

  const generatedAt = new Date().toISOString();
  const gateway = evaluationGateway({ provider, options, models });
  const outcomes = await runBankEmailEvaluation({
    cases,
    inference: gateway,
    limits: {
      maxSenderChars: numericEnv(
        'AI_EMAIL_MAX_SENDER_CHARS',
        DEFAULT_SENDER_MAX_CHARS,
      ),
      maxSubjectChars: numericEnv(
        'AI_EMAIL_MAX_SUBJECT_CHARS',
        DEFAULT_SUBJECT_MAX_CHARS,
      ),
    },
    pauseMs: options.pauseMs,
    onCase: (outcome) => {
      process.stdout.write(
        `${outcome.id} (${outcome.bank}): ${outcome.classificationMatch ? 'clasificación ok' : 'clasificación distinta'}${outcome.error ? `, error: ${outcome.error}` : ''}\n`,
      );
    },
  });
  const report = buildBankEmailEvaluationReport({
    outcomes,
    datasetVersion: BANK_EMAIL_EVALUATION_DATASET_VERSION,
    generatedAt,
    task: AI_TASK.EMAIL_CLASSIFICATION,
    requestedProvider: provider,
    requestedModel: options.model,
  });
  const markdown = renderBankEmailEvaluationMarkdown(report);
  const path = await writeReport({
    report,
    markdown,
    outDir: options.outDir,
    generatedAt,
    provider,
    model: options.model,
  });
  await publishSummary(markdown);
  process.stdout.write(`Informe guardado en ${path}\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`La evaluación no corrió: ${message}\n`);
  process.exitCode = 1;
});
