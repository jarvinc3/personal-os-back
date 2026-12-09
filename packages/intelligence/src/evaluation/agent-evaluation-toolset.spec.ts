import { z } from 'zod';
import type { AiCapabilityDefinition } from '@personal-os/contracts';
import {
  toEvaluationDescriptors,
  toEvaluationToolSpec,
} from './agent-evaluation-toolset';

function definition(
  overrides: Partial<AiCapabilityDefinition>,
): AiCapabilityDefinition {
  const schema = z.object({ month: z.string() });
  return {
    id: 'finance_monthly_summary',
    moduleSlug: 'finance',
    version: 1,
    description: 'Resumen del mes',
    inputSchema: { type: 'object' },
    outputSchema: { type: 'object' },
    effect: 'READ',
    validateInput: (value) => schema.parse(value),
    validateOutput: (value) => value as never,
    ...overrides,
  };
}

describe('toEvaluationDescriptors', () => {
  it('publica la definición sin manejadores ni validadores', () => {
    const [descriptor] = toEvaluationDescriptors({
      definitions: [
        definition({
          effect: 'WRITE',
          actionPolicy: 'CONFIRM_REQUIRED',
          reversibility: 'REVERSIBLE',
          confirmation: 'USER_PREFERENCE',
          undo: () => Promise.resolve({}),
          undoCheck: () => Promise.resolve(null),
        }),
      ],
    });

    expect(descriptor).toMatchObject({
      id: 'finance_monthly_summary',
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      undoable: true,
    });
    expect(descriptor).not.toHaveProperty('handler');
    expect(descriptor).not.toHaveProperty('validateInput');
  });
});

describe('toEvaluationToolSpec', () => {
  it('anuncia la política de una escritura en la descripción', () => {
    const spec = toEvaluationToolSpec({
      descriptor: {
        id: 'finance_budget_update_limit',
        moduleSlug: 'finance',
        version: 1,
        description: 'Cambia el tope',
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        effect: 'WRITE',
        actionPolicy: 'CONFIRM_REQUIRED',
        undoable: true,
      },
    });

    expect(spec).toMatchObject({
      name: 'finance_budget_update_limit',
      effect: 'WRITE',
      moduleSlug: 'finance',
    });
    expect(spec.description).toContain('Política de acción: CONFIRM_REQUIRED');
  });

  it('deja la descripción de una lectura tal cual', () => {
    const spec = toEvaluationToolSpec({
      descriptor: {
        id: 'finance_monthly_summary',
        moduleSlug: 'finance',
        version: 1,
        description: 'Resumen del mes',
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        effect: 'READ',
        undoable: false,
      },
    });

    expect(spec.description).toBe('Resumen del mes');
  });
});
