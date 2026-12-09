import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import type { AiAction as StoredAiAction } from '@personal-os/database';
import {
  emailMessageLink,
  emptyEmailSource,
  type AiActionEmailResolution,
  type AiActionEmailSource,
} from './ai-action-source';
import { AiActionSourceRepository } from '../infrastructure/ai-action-source.repository';

function sourceFrom(
  resolution: AiActionEmailResolution | undefined,
  baseUrl: string,
): AiActionEmailSource | null {
  if (!resolution) {
    return null;
  }
  if (resolution.availability === 'unavailable') {
    return emptyEmailSource();
  }
  return {
    subject: resolution.message.subject,
    sender: resolution.message.fromAddress,
    receivedAt: resolution.message.receivedAt,
    link: emailMessageLink(baseUrl, resolution.message.id),
  };
}

@Injectable()
export class AiActionSourceService {
  constructor(
    private readonly sourceRepository: AiActionSourceRepository,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Una fuente por acción: `null` si no viene de un correo. */
  async forActions(
    userId: string,
    actions: readonly StoredAiAction[],
  ): Promise<ReadonlyMap<string, AiActionEmailSource | null>> {
    const resolutions = await this.sourceRepository.resolveForActions(
      userId,
      actions,
    );
    const baseUrl = this.webBaseUrl();
    const sourcesByAction = new Map<string, AiActionEmailSource | null>();
    for (const action of actions) {
      sourcesByAction.set(
        action.id,
        sourceFrom(resolutions.get(action.id), baseUrl),
      );
    }
    return sourcesByAction;
  }

  /** Mismo criterio que el callback de Gmail y los enlaces de compartir. */
  private webBaseUrl(): string {
    const configured =
      this.config.get('PUBLIC_WEB_URL', { infer: true }) ??
      this.config.get('CORS_ORIGIN', { infer: true }).split(',')[0].trim();
    return configured.replace(/\/+$/, '');
  }
}
