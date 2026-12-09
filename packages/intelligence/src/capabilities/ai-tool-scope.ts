import {
  ACCOUNT_SCOPE_MODULE_SLUG,
  type AiCapabilityDescriptor,
} from '@personal-os/contracts';

/**
 * Alcance de herramientas de un turno (decisión del owner, 8 dic 2026): dentro
 * de un módulo el modelo recibe todas sus capacidades; en el chat general, las
 * lecturas de los módulos activos y las escrituras solo si las pide con
 * `request_write_tools`. Las herramientas incorporadas de la conversación
 * (recordar un dato, pedir escrituras) las suma el orquestador, no esta regla.
 */
export type AiToolScopeInput = {
  capabilities: readonly AiCapabilityDescriptor[];
  /** Primer segmento de la ruta de la vista; null en el chat general. */
  viewModuleSlug: string | null;
  /**
   * Módulos activos del usuario. `null` es «el perfil no se pudo leer»: se
   * conserva el alcance anterior y no se filtra por módulo.
   */
  enabledModuleSlugs: readonly string[] | null;
  /**
   * Módulos cuyas escrituras ya se concedieron: antes de este turno en la
   * conversación o durante él.
   */
  writeModuleSlugs?: readonly string[];
  /**
   * El presupuesto de IA agotado oculta las escrituras y la herramienta que
   * las pide; las lecturas siguen disponibles. Por defecto, permitidas.
   */
  writesAllowed?: boolean;
};

export type AiToolScope = {
  descriptors: readonly AiCapabilityDescriptor[];
  /** Módulo de la vista, si es un módulo activo: manda él y nada más. */
  moduleSlug: string | null;
  /** El turno puede pedir las escrituras de un módulo activo que aún no tiene. */
  canRequestWriteTools: boolean;
};

function isModuleEnabled(
  enabledModuleSlugs: readonly string[] | null,
  moduleSlug: string,
): boolean {
  // Las capacidades de la cuenta no tienen fila en `modules`: no hay interruptor
  // que las apague, así que el alcance las trata como siempre activas.
  if (moduleSlug === ACCOUNT_SCOPE_MODULE_SLUG) {
    return true;
  }
  if (enabledModuleSlugs === null) {
    return true;
  }
  return enabledModuleSlugs.includes(moduleSlug);
}

/**
 * La vista manda. Un chat abierto en un módulo activo que declara capacidades
 * recibe ese módulo completo; cualquier otra vista se lee como chat general.
 */
function activeViewModule({
  capabilities,
  viewModuleSlug,
  enabledModuleSlugs,
}: AiToolScopeInput): string | null {
  if (!viewModuleSlug || !isModuleEnabled(enabledModuleSlugs, viewModuleSlug)) {
    return null;
  }
  const declared = capabilities.some(
    (capability) => capability.moduleSlug === viewModuleSlug,
  );
  return declared ? viewModuleSlug : null;
}

/**
 * Un módulo aporta lecturas cuando está activo, y escrituras cuando además se
 * pidieron en este turno. Una escritura nunca sale de un módulo inactivo.
 */
function isToolInScope({
  capability,
  enabledModuleSlugs,
  grantedModuleSlugs,
  writesAllowed,
}: {
  capability: AiCapabilityDescriptor;
  enabledModuleSlugs: readonly string[] | null;
  grantedModuleSlugs: ReadonlySet<string>;
  writesAllowed: boolean;
}): boolean {
  if (!isModuleEnabled(enabledModuleSlugs, capability.moduleSlug)) {
    return false;
  }
  if (capability.effect === 'WRITE' && !writesAllowed) {
    return false;
  }
  return (
    capability.effect === 'READ' ||
    grantedModuleSlugs.has(capability.moduleSlug)
  );
}

export function resolveToolScope({
  capabilities,
  viewModuleSlug,
  enabledModuleSlugs,
  writeModuleSlugs = [],
  writesAllowed = true,
}: AiToolScopeInput): AiToolScope {
  const moduleSlug = activeViewModule({
    capabilities,
    viewModuleSlug,
    enabledModuleSlugs,
  });
  if (moduleSlug) {
    return {
      moduleSlug,
      descriptors: capabilities.filter(
        (capability) =>
          capability.moduleSlug === moduleSlug &&
          (writesAllowed || capability.effect === 'READ'),
      ),
      canRequestWriteTools: false,
    };
  }

  const grantedModuleSlugs = new Set(writeModuleSlugs);
  const descriptors = capabilities.filter((capability) =>
    isToolInScope({
      capability,
      enabledModuleSlugs,
      grantedModuleSlugs,
      writesAllowed,
    }),
  );
  const canRequestWriteTools =
    writesAllowed &&
    capabilities.some(
      (capability) =>
        capability.effect === 'WRITE' &&
        isModuleEnabled(enabledModuleSlugs, capability.moduleSlug) &&
        !grantedModuleSlugs.has(capability.moduleSlug),
    );
  return { moduleSlug: null, descriptors, canRequestWriteTools };
}

/** Por qué no se cargaron las escrituras de un módulo pedido por el modelo. */
export type AiWriteToolsErrorCode =
  | 'MODULE_REQUIRED'
  | 'MODULE_NOT_FOUND'
  | 'MODULE_NOT_ACTIVE'
  | 'MODULE_WITHOUT_WRITE_TOOLS';

export type AiWriteToolsGrant = {
  granted: true;
  moduleSlug: string;
  /** Escrituras que se suman al turno en la siguiente iteración. */
  writeCapabilityIds: readonly string[];
};

export type AiWriteToolsRefusal = {
  granted: false;
  error: { code: AiWriteToolsErrorCode; message: string };
};

export type AiWriteToolsRequest = AiWriteToolsGrant | AiWriteToolsRefusal;

function refusal(
  code: AiWriteToolsErrorCode,
  message: string,
): AiWriteToolsRefusal {
  return { granted: false, error: { code, message } };
}

function readRequestedModuleSlug(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }
  return value.trim();
}

function moduleKnownHere(
  capabilities: readonly AiCapabilityDescriptor[],
  moduleSlug: string,
): boolean {
  return capabilities.some(
    (capability) => capability.moduleSlug === moduleSlug,
  );
}

/**
 * Concede las escrituras de un módulo activo. Un módulo inactivo, inexistente
 * o sin escrituras responde un motivo en español y no suma ninguna herramienta.
 */
export function resolveWriteToolsRequest({
  capabilities,
  enabledModuleSlugs,
  requestedModuleSlug,
}: {
  capabilities: readonly AiCapabilityDescriptor[];
  enabledModuleSlugs: readonly string[] | null;
  requestedModuleSlug: unknown;
}): AiWriteToolsRequest {
  const moduleSlug = readRequestedModuleSlug(requestedModuleSlug);
  if (!moduleSlug) {
    return refusal(
      'MODULE_REQUIRED',
      'Indica el módulo cuyas herramientas de escritura necesitas.',
    );
  }
  if (!isModuleEnabled(enabledModuleSlugs, moduleSlug)) {
    if (moduleKnownHere(capabilities, moduleSlug)) {
      return refusal(
        'MODULE_NOT_ACTIVE',
        `El módulo «${moduleSlug}» no está activo en tu cuenta.`,
      );
    }
    return refusal('MODULE_NOT_FOUND', `El módulo «${moduleSlug}» no existe.`);
  }

  const writeCapabilityIds = capabilities
    .filter(
      (capability) =>
        capability.moduleSlug === moduleSlug && capability.effect === 'WRITE',
    )
    .map((capability) => capability.id);
  if (!writeCapabilityIds.length) {
    return refusal(
      'MODULE_WITHOUT_WRITE_TOOLS',
      `El módulo «${moduleSlug}» no tiene acciones de escritura.`,
    );
  }
  return { granted: true, moduleSlug, writeCapabilityIds };
}
