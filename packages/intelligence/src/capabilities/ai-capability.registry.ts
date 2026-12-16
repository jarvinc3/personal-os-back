import { Injectable } from '@nestjs/common';
import {
  AI_ACTION_POLICY_VERSION,
  AiCapabilityError,
  readAiActionPreview,
  type AiActionPreview,
  type AiActionUndoBlock,
  type AiActionUndoCheck,
  type AiActionUndoCheckBatch,
  type AiActionUndoCheckItem,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiActionUndoResult,
  type AiActionPlannedStep,
  type AiCapabilityDefinition,
  type AiCapabilityDescriptor,
  type AiCapabilityProvider,
  type AiCapabilityRegistryPort,
  type AiChoiceOption,
  type AiEntityOptionType,
  type AiExecutionContext,
  type JsonObject,
  type JsonValue,
} from '@personal-os/contracts';
import { aiActionArgumentDigest } from '../actions/application/ai-action-argument-digest';
import { isPolicyAllowedFor } from '../actions/application/ai-action-policy';
import { AiActionsRepository } from '../actions/infrastructure/ai-actions.repository';
import {
  errorMessage,
  isJsonObject,
  isJsonValue,
  readProviderDefinitions,
  toCapabilityDescriptor,
} from './ai-capability-definition';

type RegisteredCapability = {
  provider: AiCapabilityProvider;
  definition: AiCapabilityDefinition;
};

function readPlannedSteps(
  value: unknown,
  capabilityId: string,
): readonly AiActionPlannedStep[] | null {
  if (value === null) {
    return null;
  }
  if (!Array.isArray(value) || value.length === 0) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_DEFINITION',
      `Plan for capability ${capabilityId} must be a non-empty array or null`,
      { capabilityId },
    );
  }
  return value.map((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_DEFINITION',
        `Plan step for capability ${capabilityId} must be an object`,
        { capabilityId },
      );
    }
    const step = entry as Record<string, unknown>;
    if (
      typeof step.capabilityId !== 'string' ||
      !step.capabilityId.trim() ||
      !isJsonObject(step.arguments)
    ) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_DEFINITION',
        `Plan step for capability ${capabilityId} is invalid`,
        { capabilityId },
      );
    }
    return {
      capabilityId: step.capabilityId,
      arguments: step.arguments,
    };
  });
}

type MutationAuthorization = {
  registered: RegisteredCapability;
  ctx: AiExecutionContext;
  validatedArgs: JsonObject;
};

@Injectable()
export class AiCapabilityRegistry implements AiCapabilityRegistryPort {
  private readonly capabilities = new Map<string, RegisteredCapability>();
  private readonly providers = new Map<string, AiCapabilityProvider[]>();
  private readonly registeredInstances = new WeakSet<AiCapabilityProvider>();

  constructor(private readonly actions: AiActionsRepository) {}

  register(provider: AiCapabilityProvider): void {
    this.assertProviderRegistrable(provider);
    const definitions = readProviderDefinitions(provider);
    this.assertCapabilitiesAvailable(definitions);

    this.registeredInstances.add(provider);
    const moduleProviders = this.providers.get(provider.moduleSlug) ?? [];
    moduleProviders.push(provider);
    this.providers.set(provider.moduleSlug, moduleProviders);
    for (const definition of definitions) {
      this.capabilities.set(definition.id, { provider, definition });
    }
  }

  discover(moduleSlug?: string): readonly AiCapabilityDescriptor[] {
    return [...this.capabilities.values()]
      .filter(
        ({ definition }) => !moduleSlug || definition.moduleSlug === moduleSlug,
      )
      .map(({ definition }) => toCapabilityDescriptor(definition))
      .sort((left, right) => left.id.localeCompare(right.id));
  }

  async execute(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<JsonValue> {
    const registered = this.capabilities.get(capabilityId);
    if (!registered) {
      throw new AiCapabilityError(
        'CAPABILITY_NOT_FOUND',
        `Capability ${capabilityId} is not registered`,
        { capabilityId },
      );
    }
    await this.assertAvailable(registered.provider, ctx);
    const validatedArgs = this.validateInput(capabilityId, args);

    if (registered.definition.effect === 'WRITE') {
      await this.assertMutationAuthorized({
        registered,
        ctx,
        validatedArgs,
      });
    }

    let executedOutput: JsonValue;
    try {
      executedOutput = await this.runCapability({
        registered,
        ctx,
        validatedArgs,
      });
    } catch (error) {
      if (error instanceof AiCapabilityError) {
        throw error;
      }
      throw new AiCapabilityError(
        'CAPABILITY_EXECUTION_FAILED',
        `Capability ${capabilityId} failed: ${errorMessage(error)}`,
        { capabilityId },
      );
    }

    try {
      const validatedOutput =
        registered.definition.validateOutput(executedOutput);
      if (!isJsonValue(validatedOutput)) {
        throw new Error('Output validator must return a JSON value');
      }
      return validatedOutput;
    } catch (error) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_OUTPUT',
        `Invalid output for capability ${capabilityId}: ${errorMessage(error)}`,
        { capabilityId },
      );
    }
  }

  validateInput(capabilityId: string, args: unknown): JsonObject {
    const registered = this.capabilities.get(capabilityId);
    if (!registered) {
      throw new AiCapabilityError(
        'CAPABILITY_NOT_FOUND',
        `Capability ${capabilityId} is not registered`,
        { capabilityId },
      );
    }
    try {
      const validatedArgs = registered.definition.validateInput(args);
      if (!isJsonObject(validatedArgs)) {
        throw new Error('Input validator must return a JSON object');
      }
      return validatedArgs;
    } catch (error) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        `Invalid arguments for capability ${capabilityId}: ${errorMessage(error)}`,
        { capabilityId },
      );
    }
  }

  /** Si el registro que tocó la acción aplicada sigue como la dejó. */
  async undoCheck(
    ctx: AiExecutionContext,
    capabilityId: string,
    input: AiActionUndoInput,
  ): Promise<AiActionUndoBlock | null> {
    const { undoCheck } = this.undoHandlers(capabilityId);
    return undoCheck(ctx, input);
  }

  /**
   * Lo mismo para una página del historial. La capacidad que no declara su
   * comprobación agrupada se pregunta fila por fila, como antes.
   */
  async undoCheckBatch(
    ctx: AiExecutionContext,
    capabilityId: string,
    items: readonly AiActionUndoCheckItem[],
  ): Promise<ReadonlyMap<string, AiActionUndoBlock | null>> {
    const { undoCheck, undoCheckBatch } = this.undoHandlers(capabilityId);
    if (!undoCheckBatch) {
      const verdicts = await Promise.all(
        items.map(
          async (item) =>
            [item.actionId, await undoCheck(ctx, item.input)] as const,
        ),
      );
      return new Map(verdicts);
    }
    return undoCheckBatch(ctx, items);
  }

  /**
   * Deshace una acción aplicada: primero comprueba que el registro sigue
   * intacto y después aplica la inversa. Un dominio que cambió responde el
   * motivo en vez de pisar el cambio ajeno.
   */
  async undo(
    ctx: AiExecutionContext,
    capabilityId: string,
    input: AiActionUndoInput,
  ): Promise<AiActionUndoResult> {
    const { undo, undoCheck } = this.undoHandlers(capabilityId);
    const blocked = await undoCheck(ctx, input);
    if (blocked) {
      return { blocked };
    }
    let undone: JsonObject;
    try {
      undone = await undo(ctx, input);
    } catch (error) {
      if (error instanceof AiCapabilityError) {
        throw error;
      }
      throw new AiCapabilityError(
        'CAPABILITY_EXECUTION_FAILED',
        `Undo for ${capabilityId} failed: ${errorMessage(error)}`,
        { capabilityId },
      );
    }
    if (!isJsonObject(undone)) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_OUTPUT',
        `Undo for ${capabilityId} must return a JSON object`,
        { capabilityId },
      );
    }
    return { undone };
  }

  /**
   * Las dos mitades de la inversa de una acción. Una capacidad que se declara
   * reversible las declara en su definición; el registro no inventa ninguna.
   */
  private undoHandlers(capabilityId: string): {
    undo: AiActionUndoHandler;
    undoCheck: AiActionUndoCheck;
    undoCheckBatch?: AiActionUndoCheckBatch;
  } {
    const registered = this.capabilities.get(capabilityId);
    if (!registered) {
      throw new AiCapabilityError(
        'CAPABILITY_NOT_FOUND',
        `Capability ${capabilityId} is not registered`,
        { capabilityId },
      );
    }
    const { undo, undoCheck, undoCheckBatch } = registered.definition;
    if (!undo || !undoCheck) {
      throw new AiCapabilityError(
        'CAPABILITY_UNDO_NOT_DECLARED',
        `Capability ${capabilityId} does not declare how to undo`,
        { capabilityId },
      );
    }
    return { undo, undoCheck, undoCheckBatch };
  }

  /**
   * Lo que la acción tocaría hoy, con el esquema ya validado. Una definición
   * sin vista previa responde `null`; una que la declara y no cumple la forma
   * del contrato se rechaza aquí y no llega al usuario.
   */
  async preview(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: JsonObject,
  ): Promise<AiActionPreview | null> {
    const registered = this.capabilities.get(capabilityId);
    if (!registered) {
      throw new AiCapabilityError(
        'CAPABILITY_NOT_FOUND',
        `Capability ${capabilityId} is not registered`,
        { capabilityId },
      );
    }
    const handler = registered.definition.preview;
    if (!handler) {
      return null;
    }
    await this.assertAvailable(registered.provider, ctx);
    try {
      return readAiActionPreview(
        await handler(ctx, this.validateInput(capabilityId, args)),
      );
    } catch (error) {
      if (error instanceof AiCapabilityError) {
        throw error;
      }
      throw new AiCapabilityError(
        'CAPABILITY_EXECUTION_FAILED',
        `Preview for ${capabilityId} failed: ${errorMessage(error)}`,
        { capabilityId },
      );
    }
  }

  /** Los pasos de una propuesta entre módulos; sin plan, una sola acción. */
  async planAction(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<readonly AiActionPlannedStep[] | null> {
    const registered = this.capabilities.get(capabilityId);
    if (!registered) {
      throw new AiCapabilityError(
        'CAPABILITY_NOT_FOUND',
        `Capability ${capabilityId} is not registered`,
        { capabilityId },
      );
    }
    const planner = registered.definition.plan;
    if (!planner) {
      return null;
    }
    const planned = await planner(ctx, this.validateInput(capabilityId, args));
    return readPlannedSteps(planned, capabilityId);
  }

  /** El correo del que nace una acción propuesta desde el chat, o `null`. */
  async resolveActionEmailOrigin(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<string | null> {
    const registered = this.capabilities.get(capabilityId);
    if (!registered) {
      throw new AiCapabilityError(
        'CAPABILITY_NOT_FOUND',
        `Capability ${capabilityId} is not registered`,
        { capabilityId },
      );
    }
    const resolver = registered.definition.emailOrigin;
    if (!resolver) {
      return null;
    }
    const emailMessageId = await resolver(
      ctx,
      this.validateInput(capabilityId, args),
    );
    if (emailMessageId !== null && typeof emailMessageId !== 'string') {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_DEFINITION',
        `Email origin for capability ${capabilityId} must be a string or null`,
        { capabilityId },
      );
    }
    return emailMessageId;
  }

  async readContext(
    ctx: AiExecutionContext,
    moduleSlug: string,
  ): Promise<JsonObject> {
    const providers = this.providers.get(moduleSlug) ?? [];
    let unavailable = false;
    for (const provider of providers) {
      if (!(await this.isAvailable(provider, ctx))) {
        unavailable = true;
        continue;
      }
      if (!provider.readContext) {
        continue;
      }
      try {
        const context = await provider.readContext(ctx);
        if (!isJsonObject(context)) {
          throw new Error('Context provider must return a JSON object');
        }
        return context;
      } catch (error) {
        throw new AiCapabilityError(
          'CAPABILITY_CONTEXT_UNAVAILABLE',
          `Context for module ${moduleSlug} is unavailable: ${errorMessage(error)}`,
          { moduleSlug },
        );
      }
    }
    if (unavailable) {
      throw new AiCapabilityError(
        'CAPABILITY_UNAVAILABLE',
        `Module ${moduleSlug} is unavailable for this user`,
        { moduleSlug },
      );
    }
    throw new AiCapabilityError(
      'CAPABILITY_CONTEXT_UNAVAILABLE',
      `Module ${moduleSlug} has no available context provider`,
      { moduleSlug },
    );
  }

  async resolveEntity(
    ctx: AiExecutionContext,
    ref: { type: string; id: string },
  ): Promise<JsonValue | null> {
    for (const provider of this.providers.values()) {
      for (const candidate of provider) {
        if (
          !candidate.resolveEntity ||
          !(await this.isAvailable(candidate, ctx))
        ) {
          continue;
        }
        const resolved = await candidate.resolveEntity(ctx, ref);
        if (resolved !== null) {
          return resolved;
        }
      }
    }
    return null;
  }

  async listEntityOptions(
    ctx: AiExecutionContext,
    entityType: AiEntityOptionType,
  ): Promise<readonly AiChoiceOption[] | null> {
    for (const provider of this.providers.values()) {
      for (const candidate of provider) {
        if (
          !candidate.listEntityOptions ||
          !(await this.isAvailable(candidate, ctx))
        ) {
          continue;
        }
        const options = await candidate.listEntityOptions(ctx, entityType);
        if (options !== null) {
          return options;
        }
      }
    }
    return null;
  }

  /**
   * Ejecuta la acción por su manejador declarado o, si aún no se migró, por el
   * `execute` del proveedor como antes.
   */
  private runCapability({
    registered,
    ctx,
    validatedArgs,
  }: {
    registered: RegisteredCapability;
    ctx: AiExecutionContext;
    validatedArgs: JsonObject;
  }): Promise<JsonValue> {
    if (registered.definition.handler) {
      return registered.definition.handler(ctx, validatedArgs);
    }
    return registered.provider.execute(
      ctx,
      registered.definition.id,
      validatedArgs,
    );
  }

  private assertProviderRegistrable(provider: AiCapabilityProvider): void {
    if (
      typeof provider.moduleSlug !== 'string' ||
      !provider.moduleSlug.trim() ||
      this.registeredInstances.has(provider)
    ) {
      throw new AiCapabilityError(
        'CAPABILITY_CONFLICT',
        `Capability provider is already registered or has no module slug`,
        { moduleSlug: provider.moduleSlug },
      );
    }
  }

  private assertCapabilitiesAvailable(
    definitions: readonly AiCapabilityDefinition[],
  ): void {
    const pending = new Set<string>();
    for (const definition of definitions) {
      if (this.capabilities.has(definition.id) || pending.has(definition.id)) {
        throw new AiCapabilityError(
          'CAPABILITY_CONFLICT',
          `Capability ${definition.id} is already registered`,
          { capabilityId: definition.id, moduleSlug: definition.moduleSlug },
        );
      }
      pending.add(definition.id);
    }
  }

  private async assertMutationAuthorized({
    registered,
    ctx,
    validatedArgs,
  }: MutationAuthorization): Promise<void> {
    const authorization = ctx.authorization;
    if (
      !authorization ||
      !this.hasValidAuthorization(
        authorization,
        registered.definition,
        validatedArgs,
      )
    ) {
      throw new AiCapabilityError(
        'CAPABILITY_MUTATION_POLICY_REQUIRED',
        `Capability ${registered.definition.id} requires an authorized AI action`,
        { capabilityId: registered.definition.id },
      );
    }
    const claimed = await this.actions.findClaimedForExecution({
      id: authorization.actionId,
      userId: ctx.userId,
      actionType: registered.definition.id,
      policy: authorization.decision,
      policyVersion: authorization.policyVersion,
      argumentDigest: authorization.argumentDigest,
    });
    if (!claimed) {
      throw new AiCapabilityError(
        'CAPABILITY_MUTATION_POLICY_REQUIRED',
        `Capability ${registered.definition.id} requires a claimed AI action`,
        { capabilityId: registered.definition.id },
      );
    }
  }

  private hasValidAuthorization(
    authorization: NonNullable<AiExecutionContext['authorization']>,
    definition: AiCapabilityDefinition,
    validatedArgs: JsonObject,
  ): boolean {
    return (
      Boolean(authorization.actionId) &&
      Boolean(authorization.argumentDigest) &&
      authorization.capabilityId === definition.id &&
      authorization.policyVersion === AI_ACTION_POLICY_VERSION &&
      isPolicyAllowedFor({
        capability: definition,
        policy: authorization.decision,
        emailDerived: authorization.emailDerived === true,
      }) &&
      authorization.argumentDigest === aiActionArgumentDigest(validatedArgs)
    );
  }

  private async assertAvailable(
    provider: AiCapabilityProvider,
    ctx: AiExecutionContext,
  ): Promise<void> {
    if (await this.isAvailable(provider, ctx)) {
      return;
    }
    throw new AiCapabilityError(
      'CAPABILITY_UNAVAILABLE',
      `Module ${provider.moduleSlug} is unavailable for this user`,
      { moduleSlug: provider.moduleSlug },
    );
  }

  private async isAvailable(
    provider: AiCapabilityProvider,
    ctx: AiExecutionContext,
  ): Promise<boolean> {
    try {
      return provider.isAvailable ? await provider.isAvailable(ctx) : true;
    } catch {
      return false;
    }
  }
}
