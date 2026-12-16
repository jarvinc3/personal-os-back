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
import { AiEvidenceService } from './ai-evidence.service';
import {
  messageVerifyBatchDefinition,
  messageVerifyDefinition,
  reviewGroupListDefinition,
  reviewGroupVerifyDefinition,
  reviewQueueListDefinition,
} from './ai-review-ai-actions';
import {
  runCompareDefinition,
  runEvaluateDefinition,
  runListDefinition,
} from './ai-run-ai-actions';

/** Revisión, verificaciones y corridas de evaluación del agente. */
@Injectable()
export class AiEvidenceAiCapabilities implements AiCapabilityProvider {
  readonly moduleSlug = AI_MODULE_SLUG;

  constructor(
    private readonly evidence: AiEvidenceService,
    private readonly prisma: PrismaService,
  ) {}

  describe(): readonly AiCapabilityDefinition[] {
    return [
      reviewQueueListDefinition({ evidence: this.evidence }),
      reviewGroupListDefinition({ evidence: this.evidence }),
      reviewGroupVerifyDefinition({ evidence: this.evidence }),
      messageVerifyBatchDefinition({ evidence: this.evidence }),
      messageVerifyDefinition({ evidence: this.evidence }),
      runListDefinition({ evidence: this.evidence }),
      runEvaluateDefinition({ evidence: this.evidence }),
      runCompareDefinition({ evidence: this.evidence }),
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
