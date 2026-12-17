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
import { AiSignalsService } from './ai-signals.service';
import {
  signalGetDefinition,
  signalListDefinition,
} from './ai-signal-ai-actions';

/** Las señales propias que el agente puede consultar. */
@Injectable()
export class AiSignalsAiCapabilities implements AiCapabilityProvider {
  readonly moduleSlug = AI_MODULE_SLUG;

  constructor(
    private readonly signals: AiSignalsService,
    private readonly prisma: PrismaService,
  ) {}

  describe(): readonly AiCapabilityDefinition[] {
    return [
      signalListDefinition({ signals: this.signals, prisma: this.prisma }),
      signalGetDefinition({ signals: this.signals, prisma: this.prisma }),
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
