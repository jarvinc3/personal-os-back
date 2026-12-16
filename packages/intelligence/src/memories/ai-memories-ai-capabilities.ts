import { Injectable } from '@nestjs/common';
import {
  executeDeclaredCapability,
  type AiCapabilityDefinition,
  type AiCapabilityProvider,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { PrismaService } from '@personal-os/database';
import {
  AI_MODULE_SLUG,
  isAiModuleEnabled,
} from '../capabilities/ai-module-availability';
import { AiMemoriesService } from './ai-memories.service';
import {
  memoryConfirmDefinition,
  memoryDeleteDefinition,
  memoryDiscardDefinition,
  memoryListDefinition,
  memoryUpdateDefinition,
} from './ai-memory-ai-actions';

/** Las memorias que el agente consulta, edita, confirma, descarta y borra. */
@Injectable()
export class AiMemoriesAiCapabilities implements AiCapabilityProvider {
  readonly moduleSlug = AI_MODULE_SLUG;

  constructor(
    private readonly memories: AiMemoriesService,
    private readonly prisma: PrismaService,
  ) {}

  describe(): readonly AiCapabilityDefinition[] {
    return [
      memoryListDefinition({ memories: this.memories }),
      memoryUpdateDefinition({ memories: this.memories }),
      memoryConfirmDefinition({ memories: this.memories }),
      memoryDiscardDefinition({ memories: this.memories }),
      memoryDeleteDefinition({ memories: this.memories }),
    ];
  }

  isAvailable(ctx: AiExecutionContext): Promise<boolean> {
    return isAiModuleEnabled(this.prisma, ctx.userId);
  }

  execute(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<JsonObject> {
    return executeDeclaredCapability({
      definitions: this.describe(),
      ctx,
      capabilityId,
      args,
    });
  }
}
