import {
  ACCOUNT_SCOPE_MODULE_SLUG,
  type AiCapabilityDescriptor,
} from '@personal-os/contracts';
import {
  resolveToolScope,
  resolveWriteToolsRequest,
  type AiToolScopeInput,
} from './ai-tool-scope';

function capability(
  id: string,
  moduleSlug: string,
  effect: 'READ' | 'WRITE',
): AiCapabilityDescriptor {
  return {
    id,
    moduleSlug,
    version: 1,
    description: `${id} de ${moduleSlug}`,
    inputSchema: { type: 'object' },
    outputSchema: { type: 'object' },
    effect,
    ...(effect === 'WRITE'
      ? { actionPolicy: 'CONFIRM_REQUIRED' as const }
      : {}),
  };
}

const financeRead = capability('finance_monthly_summary', 'finance', 'READ');
const financeWrite = capability(
  'finance_budget_update_limit',
  'finance',
  'WRITE',
);
const agendaRead = capability('agenda_next_event', 'agenda', 'READ');
const agendaWrite = capability('agenda_create_event', 'agenda', 'WRITE');
const accountWrite = capability(
  'user_profile_update',
  ACCOUNT_SCOPE_MODULE_SLUG,
  'WRITE',
);
const capabilities: readonly AiCapabilityDescriptor[] = [
  financeRead,
  financeWrite,
  agendaRead,
  agendaWrite,
  accountWrite,
];

function ids(scope: {
  descriptors: readonly AiCapabilityDescriptor[];
}): string[] {
  return scope.descriptors.map((descriptor) => descriptor.id);
}

describe('resolveToolScope', () => {
  type Case = {
    name: string;
    input: Omit<AiToolScopeInput, 'capabilities'>;
    expected: {
      ids: string[];
      moduleSlug: string | null;
      canRequestWriteTools: boolean;
    };
  };

  const cases: readonly Case[] = [
    {
      name: 'el chat dentro de Finanzas recibe todo Finanzas y nada de otro módulo',
      input: {
        viewModuleSlug: 'finance',
        enabledModuleSlugs: ['finance', 'agenda'],
      },
      expected: {
        ids: [financeRead.id, financeWrite.id],
        moduleSlug: 'finance',
        canRequestWriteTools: false,
      },
    },
    {
      name: 'el chat general recibe solo las lecturas de los módulos activos',
      input: { viewModuleSlug: null, enabledModuleSlugs: ['finance'] },
      expected: {
        ids: [financeRead.id],
        moduleSlug: null,
        canRequestWriteTools: true,
      },
    },
    {
      name: 'el chat general suma las escrituras de un módulo ya pedido',
      input: {
        viewModuleSlug: null,
        enabledModuleSlugs: ['finance'],
        writeModuleSlugs: ['finance'],
      },
      expected: {
        ids: [financeRead.id, financeWrite.id],
        moduleSlug: null,
        // Las escrituras de la cuenta todavía no se pidieron.
        canRequestWriteTools: true,
      },
    },
    {
      name: 'el chat general no ofrece escrituras de un módulo inactivo',
      input: { viewModuleSlug: null, enabledModuleSlugs: ['agenda'] },
      expected: {
        ids: [agendaRead.id],
        moduleSlug: null,
        canRequestWriteTools: true,
      },
    },
    {
      name: 'una vista de un módulo inactivo se lee como chat general',
      input: {
        viewModuleSlug: 'finance',
        enabledModuleSlugs: ['agenda'],
        writeModuleSlugs: ['finance'],
      },
      expected: {
        ids: [agendaRead.id],
        moduleSlug: null,
        canRequestWriteTools: true,
      },
    },
    {
      name: 'una vista sin capacidades registradas se lee como chat general',
      input: { viewModuleSlug: 'settings', enabledModuleSlugs: ['finance'] },
      expected: {
        ids: [financeRead.id],
        moduleSlug: null,
        canRequestWriteTools: true,
      },
    },
    {
      name: 'sin módulos activos solo queda pedir las escrituras de la cuenta',
      input: { viewModuleSlug: null, enabledModuleSlugs: [] },
      expected: { ids: [], moduleSlug: null, canRequestWriteTools: true },
    },
    {
      name: 'sin perfil se conservan las lecturas y las escrituras se piden',
      input: { viewModuleSlug: null, enabledModuleSlugs: null },
      expected: {
        ids: [financeRead.id, agendaRead.id],
        moduleSlug: null,
        canRequestWriteTools: true,
      },
    },
  ];

  it.each(cases)('$name', ({ input, expected }) => {
    const scope = resolveToolScope({ capabilities, ...input });

    expect(ids(scope)).toEqual(expected.ids);
    expect(scope.moduleSlug).toBe(expected.moduleSlug);
    expect(scope.canRequestWriteTools).toBe(expected.canRequestWriteTools);
  });

  it('en el chat de un módulo no pide escrituras: ya las tiene todas', () => {
    const scope = resolveToolScope({
      capabilities,
      viewModuleSlug: 'finance',
      enabledModuleSlugs: ['finance', 'agenda'],
      writeModuleSlugs: ['agenda'],
    });

    expect(scope.canRequestWriteTools).toBe(false);
    expect(ids(scope)).not.toContain(agendaWrite.id);
  });

  it('con el presupuesto agotado deja solo las lecturas del módulo', () => {
    const scope = resolveToolScope({
      capabilities,
      viewModuleSlug: 'finance',
      enabledModuleSlugs: ['finance'],
      writesAllowed: false,
    });

    expect(ids(scope)).toEqual([financeRead.id]);
    expect(scope.canRequestWriteTools).toBe(false);
  });

  it('apagar un módulo retira sus escrituras aunque estuvieran concedidas', () => {
    const before = resolveToolScope({
      capabilities,
      viewModuleSlug: null,
      enabledModuleSlugs: ['finance'],
      writeModuleSlugs: ['finance'],
    });
    const after = resolveToolScope({
      capabilities,
      viewModuleSlug: null,
      enabledModuleSlugs: [],
      writeModuleSlugs: ['finance'],
    });

    expect(ids(before)).toEqual([financeRead.id, financeWrite.id]);
    expect(ids(after)).toEqual([]);
    expect(after.canRequestWriteTools).toBe(true);
  });

  it('las escrituras de la cuenta no salen de la vista de un módulo', () => {
    const scope = resolveToolScope({
      capabilities,
      viewModuleSlug: 'finance',
      enabledModuleSlugs: ['finance'],
      writeModuleSlugs: [ACCOUNT_SCOPE_MODULE_SLUG],
    });

    expect(ids(scope)).toEqual([financeRead.id, financeWrite.id]);
  });

  it('las lecturas de la cuenta están siempre disponibles aunque no haya módulos activos', () => {
    const accountRead = capability(
      'notification_unread_count',
      ACCOUNT_SCOPE_MODULE_SLUG,
      'READ',
    );
    const scope = resolveToolScope({
      capabilities: [financeRead, accountRead, accountWrite],
      viewModuleSlug: null,
      enabledModuleSlugs: [],
    });

    expect(ids(scope)).toEqual([accountRead.id]);
    expect(scope.canRequestWriteTools).toBe(true);
  });

  it('las escrituras de la cuenta se piden como cualquier módulo activo', () => {
    const grant = resolveWriteToolsRequest({
      capabilities,
      enabledModuleSlugs: ['agenda'],
      requestedModuleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    });

    expect(grant).toEqual({
      granted: true,
      moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
      writeCapabilityIds: [accountWrite.id],
    });
  });

  it('con el presupuesto agotado no ofrece escrituras ni la herramienta que las pide', () => {
    const scope = resolveToolScope({
      capabilities,
      viewModuleSlug: null,
      enabledModuleSlugs: ['finance', 'agenda'],
      writeModuleSlugs: ['finance'],
      writesAllowed: false,
    });

    expect(ids(scope)).toEqual([financeRead.id, agendaRead.id]);
    expect(scope.canRequestWriteTools).toBe(false);
  });
});

describe('resolveWriteToolsRequest', () => {
  it('concede las escrituras de un módulo activo', () => {
    const request = resolveWriteToolsRequest({
      capabilities,
      enabledModuleSlugs: ['finance'],
      requestedModuleSlug: 'finance',
    });

    expect(request).toEqual({
      granted: true,
      moduleSlug: 'finance',
      writeCapabilityIds: [financeWrite.id],
    });
  });

  it('acepta el módulo con espacios alrededor', () => {
    const request = resolveWriteToolsRequest({
      capabilities,
      enabledModuleSlugs: ['finance'],
      requestedModuleSlug: '  finance  ',
    });

    expect(request).toMatchObject({ granted: true, moduleSlug: 'finance' });
  });

  it('exige el módulo', () => {
    const request = resolveWriteToolsRequest({
      capabilities,
      enabledModuleSlugs: ['finance'],
      requestedModuleSlug: '   ',
    });

    expect(request).toMatchObject({
      granted: false,
      error: { code: 'MODULE_REQUIRED' },
    });
  });

  it('rechaza un módulo inactivo aunque exista', () => {
    const request = resolveWriteToolsRequest({
      capabilities,
      enabledModuleSlugs: ['agenda'],
      requestedModuleSlug: 'finance',
    });

    expect(request).toEqual({
      granted: false,
      error: {
        code: 'MODULE_NOT_ACTIVE',
        message: 'El módulo «finance» no está activo en tu cuenta.',
      },
    });
  });

  it('rechaza un módulo que no existe', () => {
    const request = resolveWriteToolsRequest({
      capabilities,
      enabledModuleSlugs: ['finance'],
      requestedModuleSlug: 'keep-awake',
    });

    expect(request).toEqual({
      granted: false,
      error: {
        code: 'MODULE_NOT_FOUND',
        message: 'El módulo «keep-awake» no existe.',
      },
    });
  });

  it('rechaza un módulo activo sin escrituras', () => {
    const request = resolveWriteToolsRequest({
      capabilities: [financeRead],
      enabledModuleSlugs: null,
      requestedModuleSlug: 'finance',
    });

    expect(request).toMatchObject({
      granted: false,
      error: { code: 'MODULE_WITHOUT_WRITE_TOOLS' },
    });
  });

  it('lo concedido en un turno entra al alcance del siguiente', () => {
    const grant = resolveWriteToolsRequest({
      capabilities,
      enabledModuleSlugs: ['finance'],
      requestedModuleSlug: 'finance',
    });
    if (!grant.granted) {
      throw new Error('Finance debía conceder sus escrituras');
    }
    const scope = resolveToolScope({
      capabilities,
      viewModuleSlug: null,
      enabledModuleSlugs: ['finance'],
      writeModuleSlugs: [grant.moduleSlug],
    });

    expect(ids(scope)).toEqual([financeRead.id, financeWrite.id]);
  });
});
