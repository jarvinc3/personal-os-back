import { Injectable } from '@nestjs/common';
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
import { AiEvidenceService } from '../evidence/ai-evidence.service';
import { AiEmailSourceService } from './ai-email-source.service';
import { AI_EMAIL_MODULE_SLUG } from './ai-email-ai-constants';
import { emailAiCapabilityDefinitions } from './ai-email-ai-definitions';
import { AiEmailAiOperations } from './ai-email-ai-operations';
import { EmailProductProposalsService } from './email-product-proposals.service';
import { EmailSampleImportService } from './email-sample-import.service';
import { EmailUsageService } from './email-usage.service';
import { GmailSyncService } from './gmail-sync.service';

/**
 * Capacidades del módulo `ai`: correo conectado, mensajes, uso, dataset,
 * diagnóstico y propuestas de producto detectadas en correos. Las lecturas de
 * correo devuelven solo campos mínimos y el texto de correo viaja delimitado
 * como dato; las escrituras siguen la política común de acciones.
 */
@Injectable()
export class AiEmailAiCapabilities implements AiCapabilityProvider {
  readonly moduleSlug = AI_EMAIL_MODULE_SLUG;
  private readonly operations: AiEmailAiOperations;

  // eslint-disable-next-line max-params -- Cada servicio del flujo de correo se delega sin duplicar reglas.
  constructor(
    email: AiEmailSourceService,
    sync: GmailSyncService,
    usage: EmailUsageService,
    evidence: AiEvidenceService,
    proposals: EmailProductProposalsService,
    sampleImport: EmailSampleImportService,
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.operations = new AiEmailAiOperations({
      email,
      sync,
      usage,
      evidence,
      proposals,
      sampleImport,
      prisma: this.prisma,
      config,
    });
  }

  describe(): readonly AiCapabilityDefinition[] {
    return emailAiCapabilityDefinitions({
      moduleSlug: this.moduleSlug,
      operations: this.operations,
    });
  }

  async isAvailable(ctx: AiExecutionContext): Promise<boolean> {
    const enabled = await this.prisma.userModule.findFirst({
      where: {
        userId: ctx.userId,
        isEnabled: true,
        module: { slug: AI_EMAIL_MODULE_SLUG },
      },
      select: { id: true },
    });
    return Boolean(enabled);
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
