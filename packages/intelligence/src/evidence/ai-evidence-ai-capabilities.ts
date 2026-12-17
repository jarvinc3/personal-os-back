import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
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
import { readEmailHolderIdentity } from '../email/email-holder-identity';
import type { EmailTextViewMasking } from '../email/ai-email-ai-views';
import { AiEvidenceService } from './ai-evidence.service';
import type { ReadEmailTextMasking } from './ai-review-execution';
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
    @Optional()
    private readonly config?: ConfigService<Env, true>,
  ) {}

  private readMasking: ReadEmailTextMasking = async (userId) =>
    this.emailTextMasking(userId);

  private async emailTextMasking(
    userId: string,
  ): Promise<EmailTextViewMasking> {
    const identity = await readEmailHolderIdentity(this.prisma, userId);
    const bankSenderDomains = this.config?.get('AI_EMAIL_BANK_SENDER_DOMAINS', {
      infer: true,
    });
    return {
      ...identity,
      preserveEmailDomains: bankSenderDomains ?? [],
    };
  }

  describe(): readonly AiCapabilityDefinition[] {
    return [
      reviewQueueListDefinition({
        evidence: this.evidence,
        readMasking: this.readMasking,
      }),
      reviewGroupListDefinition({
        evidence: this.evidence,
        readMasking: this.readMasking,
      }),
      reviewGroupVerifyDefinition({
        evidence: this.evidence,
        readMasking: this.readMasking,
      }),
      messageVerifyBatchDefinition({
        evidence: this.evidence,
        readMasking: this.readMasking,
      }),
      messageVerifyDefinition({
        evidence: this.evidence,
        readMasking: this.readMasking,
      }),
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
