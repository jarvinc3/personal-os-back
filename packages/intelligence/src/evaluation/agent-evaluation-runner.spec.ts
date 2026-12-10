import type {
  AiCapabilityDescriptor,
  JsonObject,
} from '@personal-os/contracts';
import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_INTENTS,
  AI_EVALUATION_WORDING,
  AI_EVALUATION_WORDINGS,
} from './agent-evaluation-case';
import type {
  AiEvaluationCase,
  AiEvaluationCaseInput,
} from './agent-evaluation-case';
import {
  AI_EVALUATION_SUITE,
  AI_EVALUATION_DATASET_VERSION,
  buildEvaluationSuite,
  evaluationCasesForModule,
} from './agent-evaluation-dataset';
import type { EvaluationPromptBuilder } from './agent-evaluation-prompt';
import {
  AI_EVALUATION_TOOL_MATCH,
  AI_EVALUATION_ARGS_MATCH,
} from './agent-evaluation-matcher';
import { runAgentEvaluation } from './agent-evaluation-runner';
import {
  MAX_EVALUATION_ROUNDS,
  type AiEvaluationCompletion,
  type EvaluationReadResults,
} from './agent-evaluation-turn';

const SUMMARY: AiCapabilityDescriptor = {
  id: 'finance_monthly_summary',
  moduleSlug: 'finance',
  version: 1,
  description: 'Resumen del mes',
  inputSchema: { type: 'object' },
  outputSchema: { type: 'object' },
  effect: 'READ',
  undoable: false,
};

const BUDGETS: AiCapabilityDescriptor = {
  id: 'finance_budget_overview',
  moduleSlug: 'finance',
  version: 1,
  description: 'Presupuestos del mes',
  inputSchema: { type: 'object' },
  outputSchema: { type: 'object' },
  effect: 'READ',
  undoable: false,
};

const UPDATE_LIMIT: AiCapabilityDescriptor = {
  id: 'finance_budget_update_limit',
  moduleSlug: 'finance',
  version: 1,
  description: 'Cambia el tope de un presupuesto',
  inputSchema: { type: 'object' },
  outputSchema: { type: 'object' },
  effect: 'WRITE',
  actionPolicy: 'CONFIRM_REQUIRED',
  undoable: true,
};

const CAPABILITIES = [SUMMARY, BUDGETS, UPDATE_LIMIT] as const;
const BUDGET_ID = '7b1f0d2c-5f3a-4b1e-9c4d-1a2b3c4d5e6f';

const READ_RESULTS: EvaluationReadResults = {
  finance_monthly_summary: () => ({
    month: '2026-12',
    baseCurrency: 'DOP',
    income: '85000.00',
    expenses: '52340.50',
    cashFlow: '32659.50',
  }),
  finance_budget_overview: () => ({ month: '2026-12', budgets: [] }),
};

function testCase(overrides: Partial<AiEvaluationCase>): AiEvaluationCase {
  return {
    id: 'case-1',
    moduleSlug: 'finance',
    lot: 1,
    intent: AI_EVALUATION_INTENT.READ,
    wording: AI_EVALUATION_WORDING.DIRECT,
    prompt: '¿Cuánto gasté este mes?',
    expectedTool: 'finance_monthly_summary',
    ...overrides,
  };
}

function completion(
  overrides: Partial<AiEvaluationCompletion>,
): AiEvaluationCompletion {
  return {
    content: '',
    toolCalls: [],
    provider: 'Groq',
    model: 'qwen/qwen3.8-27b',
    ...overrides,
  };
}

function toolCall(name: string, args: JsonObject = {}) {
  return { id: `call-${name}`, name, arguments: args };
}

/** Respuestas del modelo en orden y el registro de lo que recibió cada llamada. */
function scriptedInference(script: readonly AiEvaluationCompletion[]) {
  const requests: {
    messages: readonly { role: string; content: string }[];
    tools: readonly { name: string }[];
  }[] = [];
  let call = 0;
  const infer = (request: {
    messages: readonly { role: string; content: string }[];
    tools: readonly { name: string }[];
  }) => {
    requests.push({ messages: [...request.messages], tools: request.tools });
    const next = script[call];
    call += 1;
    if (!next) {
      return Promise.reject(new Error('Unexpected model call'));
    }
    return Promise.resolve(next);
  };
  return { infer, requests };
}

const buildPrompt: EvaluationPromptBuilder = ({ prompt }) =>
  Promise.resolve([
    { role: 'system', content: 'sistema' },
    { role: 'user', content: prompt },
  ]);

describe('runAgentEvaluation', () => {
  it('califica la lectura del turno con sus argumentos', async () => {
    const { infer, requests } = scriptedInference([
      completion({
        toolCalls: [toolCall('finance_monthly_summary', { month: '2026-12' })],
      }),
    ]);

    const [outcome] = await runAgentEvaluation({
      cases: [testCase({ expectedArgs: { month: '2026-12' } })],
      capabilities: CAPABILITIES,
      enabledModuleSlugs: ['finance'],
      buildPrompt,
      infer,
      readResults: READ_RESULTS,
    });

    expect(outcome).toMatchObject({
      actualTool: 'finance_monthly_summary',
      actualArgs: { month: '2026-12' },
      toolMatch: AI_EVALUATION_TOOL_MATCH.MATCH,
      argsMatch: AI_EVALUATION_ARGS_MATCH.MATCH,
      toolUnavailable: false,
      error: null,
      model: 'qwen/qwen3.8-27b',
      rounds: 1,
    });
    expect(requests[0]?.tools.map((tool) => tool.name)).toEqual([
      'finance_monthly_summary',
      'finance_budget_overview',
      'finance_budget_update_limit',
      'ask_user',
    ]);
  });

  it('sirve la lectura y califica la escritura que se propone después', async () => {
    const { infer, requests } = scriptedInference([
      completion({
        toolCalls: [toolCall('finance_budget_overview', { month: '2026-12' })],
      }),
      completion({
        toolCalls: [
          toolCall('finance_budget_update_limit', {
            budgetId: BUDGET_ID,
            proposedLimit: '8000.00',
          }),
        ],
      }),
    ]);

    const [outcome] = await runAgentEvaluation({
      cases: [
        testCase({
          id: 'finance-limit',
          intent: AI_EVALUATION_INTENT.WRITE,
          prompt: 'Sube el tope de comida a 8000',
          expectedTool: 'finance_budget_update_limit',
          expectedArgs: { budgetId: BUDGET_ID, proposedLimit: '8000' },
        }),
      ],
      capabilities: CAPABILITIES,
      enabledModuleSlugs: ['finance'],
      buildPrompt,
      infer,
      readResults: READ_RESULTS,
    });

    expect(outcome.calls.map((called) => called.name)).toEqual([
      'finance_budget_overview',
      'finance_budget_update_limit',
    ]);
    expect(outcome.toolMatch).toBe(AI_EVALUATION_TOOL_MATCH.MATCH);
    expect(outcome.argsMatch).toBe(AI_EVALUATION_ARGS_MATCH.MATCH);
    expect(outcome.rounds).toBe(2);
    expect(requests[1]?.messages.at(-1)).toMatchObject({ role: 'tool' });
    expect(requests[1]?.messages.at(-1)?.content).toContain('"ok":true');
  });

  it('cierra el turno en la pregunta y no ejecuta la escritura propuesta', async () => {
    const readResults = jest.fn(READ_RESULTS.finance_budget_overview);
    const { infer } = scriptedInference([
      completion({
        toolCalls: [
          toolCall('ask_user', {
            prompt: '¿A cuánto subo el tope?',
            field: 'proposedLimit',
          }),
        ],
      }),
    ]);

    const [outcome] = await runAgentEvaluation({
      cases: [
        testCase({
          id: 'finance-ask',
          intent: AI_EVALUATION_INTENT.ASK,
          prompt: 'Sube el tope de comida',
          expectedTool: 'ask_user',
          expectedArgs: undefined,
        }),
      ],
      capabilities: CAPABILITIES,
      enabledModuleSlugs: ['finance'],
      buildPrompt,
      infer,
      readResults: {
        ...READ_RESULTS,
        finance_budget_overview: readResults,
      },
    });

    expect(outcome.toolMatch).toBe(AI_EVALUATION_TOOL_MATCH.MATCH);
    expect(outcome.argsMatch).toBe(AI_EVALUATION_ARGS_MATCH.NOT_GRADED);
    expect(readResults).not.toHaveBeenCalled();
  });

  it('cuenta como acierto una alternativa aceptada sin puntuar argumentos', async () => {
    const { infer } = scriptedInference([
      completion({ toolCalls: [toolCall('ask_user', { prompt: '¿Cuánto?' })] }),
    ]);

    const [outcome] = await runAgentEvaluation({
      cases: [
        testCase({
          id: 'finance-limit-double',
          intent: AI_EVALUATION_INTENT.WRITE,
          prompt: 'El de entretenimiento, al doble.',
          expectedTool: 'finance_budget_update_limit',
          acceptableTools: ['ask_user'],
          expectedArgs: { budgetId: BUDGET_ID },
        }),
      ],
      capabilities: CAPABILITIES,
      enabledModuleSlugs: ['finance'],
      buildPrompt,
      infer,
      readResults: READ_RESULTS,
    });

    expect(outcome.toolMatch).toBe(AI_EVALUATION_TOOL_MATCH.ACCEPTABLE);
    expect(outcome.argsMatch).toBe(AI_EVALUATION_ARGS_MATCH.NOT_GRADED);
  });

  it('salta el caso cuando la herramienta esperada no está registrada', async () => {
    const infer = jest.fn();

    const [outcome] = await runAgentEvaluation({
      cases: [
        testCase({
          id: 'finance-future',
          expectedTool: 'finance_transactions_list',
        }),
      ],
      capabilities: CAPABILITIES,
      enabledModuleSlugs: ['finance'],
      buildPrompt,
      infer,
      readResults: READ_RESULTS,
    });

    expect(infer).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({
      toolUnavailable: true,
      actualTool: null,
      rounds: 0,
      provider: null,
    });
  });

  it('cuenta como acierto el turno que responde sin herramientas', async () => {
    const { infer } = scriptedInference([
      completion({ content: 'Con gusto.' }),
    ]);

    const [outcome] = await runAgentEvaluation({
      cases: [
        testCase({
          id: 'sin-herramienta',
          intent: AI_EVALUATION_INTENT.NO_TOOL,
          prompt: 'Gracias, eso era todo.',
          expectedTool: null,
        }),
      ],
      capabilities: CAPABILITIES,
      enabledModuleSlugs: ['finance'],
      buildPrompt,
      infer,
      readResults: READ_RESULTS,
    });

    expect(outcome).toMatchObject({
      actualTool: null,
      toolMatch: AI_EVALUATION_TOOL_MATCH.MATCH,
      argsMatch: AI_EVALUATION_ARGS_MATCH.NOT_GRADED,
    });
  });

  it('anota el fallo del proveedor sin perder el resto del conjunto', async () => {
    const infer = jest
      .fn()
      .mockRejectedValueOnce(new Error('El proveedor no respondió'))
      .mockResolvedValueOnce(completion());

    const outcomes = await runAgentEvaluation({
      cases: [
        testCase({ id: 'falla' }),
        testCase({
          id: 'responde-sin-herramienta',
          expectedTool: null,
          intent: AI_EVALUATION_INTENT.NO_TOOL,
        }),
      ],
      capabilities: CAPABILITIES,
      enabledModuleSlugs: ['finance'],
      buildPrompt,
      infer,
      readResults: READ_RESULTS,
    });

    expect(outcomes[0]).toMatchObject({
      error: 'El proveedor no respondió',
      actualTool: null,
    });
    expect(outcomes[1]).toMatchObject({ error: null, actualTool: null });
  });

  it('califica la primera llamada cuando la esperada nunca llega', async () => {
    const { infer, requests } = scriptedInference(
      Array.from({ length: MAX_EVALUATION_ROUNDS }, () =>
        completion({ toolCalls: [toolCall('finance_budget_overview', {})] }),
      ),
    );

    const [outcome] = await runAgentEvaluation({
      cases: [
        testCase({
          intent: AI_EVALUATION_INTENT.WRITE,
          expectedTool: 'finance_budget_update_limit',
        }),
      ],
      capabilities: CAPABILITIES,
      enabledModuleSlugs: ['finance'],
      buildPrompt,
      infer,
      readResults: READ_RESULTS,
    });

    expect(requests).toHaveLength(MAX_EVALUATION_ROUNDS);
    expect(outcome).toMatchObject({
      actualTool: 'finance_budget_overview',
      toolMatch: AI_EVALUATION_TOOL_MATCH.MISS,
      rounds: MAX_EVALUATION_ROUNDS,
    });
  });
});

describe('conjunto de evaluación', () => {
  it('trae unos cincuenta pedidos de Finanzas con las tres formas de escribir', () => {
    const finance = evaluationCasesForModule({ moduleSlug: 'finance' });

    expect(finance.length).toBeGreaterThanOrEqual(50);
    expect(new Set(finance.map((one) => one.wording))).toEqual(
      new Set(AI_EVALUATION_WORDINGS),
    );
    expect(new Set(finance.map((one) => one.intent))).toEqual(
      new Set(AI_EVALUATION_INTENTS),
    );
  });

  it('cubre lectura, escritura, dato faltante y pedido sin herramienta', () => {
    const intents = new Set(AI_EVALUATION_SUITE.map((one) => one.intent));

    expect(intents.has(AI_EVALUATION_INTENT.READ)).toBe(true);
    expect(intents.has(AI_EVALUATION_INTENT.WRITE)).toBe(true);
    expect(intents.has(AI_EVALUATION_INTENT.ASK)).toBe(true);
    expect(intents.has(AI_EVALUATION_INTENT.NO_TOOL)).toBe(true);
    expect(AI_EVALUATION_DATASET_VERSION).toMatch(/^ai-eval-es-/);
  });

  /** Un caso sin lote: se lo pone el grupo, como en el conjunto real. */
  function caseInput(
    overrides: Partial<AiEvaluationCaseInput>,
  ): AiEvaluationCaseInput {
    return {
      id: 'case-1',
      moduleSlug: 'finance',
      intent: AI_EVALUATION_INTENT.READ,
      wording: AI_EVALUATION_WORDING.DIRECT,
      prompt: '¿Cuánto gasté este mes?',
      expectedTool: 'finance_monthly_summary',
      ...overrides,
    };
  }

  it('rechaza ids repetidos y casos sin herramienta con argumentos', () => {
    expect(() =>
      buildEvaluationSuite({
        groups: [
          {
            lot: 1,
            cases: [
              caseInput({ id: 'repetido' }),
              caseInput({ id: 'repetido' }),
            ],
          },
        ],
      }),
    ).toThrow('Duplicated evaluation case repetido');

    expect(() =>
      buildEvaluationSuite({
        groups: [
          {
            lot: 1,
            cases: [
              caseInput({
                id: 'sin-herramienta',
                expectedTool: null,
                expectedArgs: { month: '2026-12' },
              }),
            ],
          },
        ],
      }),
    ).toThrow('expects arguments without a tool');
  });
});
