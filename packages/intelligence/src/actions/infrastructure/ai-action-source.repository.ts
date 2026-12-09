import { Injectable } from '@nestjs/common';
import type { AiAction as StoredAiAction } from '@personal-os/database';
import { PrismaService } from '@personal-os/database';
import { AI_ACTION_ORIGIN_TYPE } from '../application/ai-action-origin';
import {
  isEmailDerivedSignalType,
  type AiActionEmailResolution,
} from '../application/ai-action-source';

const EMAIL_MESSAGE_SOURCE_TYPE = 'EMAIL_MESSAGE';

type SourceAction = Pick<
  StoredAiAction,
  'id' | 'originType' | 'originReference'
>;

type EmailSourceCandidate = SourceAction & { originReference: string };

type SignalSourceRow = {
  id: string;
  sourceType: string;
  sourceId: string;
};

type EmailMessageRefRow = {
  id: string;
  subject: string;
  fromAddress: string;
  receivedAt: Date;
};

type SuggestedSourceResolution = {
  messageIdByAction: Map<string, string>;
  unavailableActionIds: Set<string>;
};

function isEmailSourceCandidate(
  action: SourceAction,
): action is EmailSourceCandidate {
  if (typeof action.originReference !== 'string') {
    return false;
  }
  return (
    action.originType === AI_ACTION_ORIGIN_TYPE.EMAIL ||
    action.originType === AI_ACTION_ORIGIN_TYPE.SUGGESTION
  );
}

@Injectable()
export class AiActionSourceRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resuelve el correo de origen de las acciones que pueden tenerlo. Solo lee
   * metadatos del correo; el cuerpo no se toca. La cadena es la que guardó el
   * back: sugerencia proactiva → señal → mensaje, o el mensaje directo.
   */
  async resolveForActions(
    userId: string,
    actions: readonly SourceAction[],
  ): Promise<Map<string, AiActionEmailResolution>> {
    const candidates = actions.filter(isEmailSourceCandidate);
    const direct = new Map<string, string>();
    for (const action of candidates) {
      if (action.originType === AI_ACTION_ORIGIN_TYPE.EMAIL) {
        direct.set(action.id, action.originReference);
      }
    }
    const suggested = await this.resolveSuggestedSources(userId, candidates);
    const messageIdByAction = new Map(direct);
    for (const [actionId, messageId] of suggested.messageIdByAction) {
      messageIdByAction.set(actionId, messageId);
    }
    const messages = await this.findMessages(userId, [
      ...messageIdByAction.values(),
    ]);
    const byMessageId = new Map(
      messages.map((message) => [message.id, message]),
    );
    const resolutions = new Map<string, AiActionEmailResolution>();
    for (const [actionId, messageId] of messageIdByAction) {
      const message = byMessageId.get(messageId);
      resolutions.set(
        actionId,
        message
          ? {
              availability: 'available',
              message: {
                id: message.id,
                subject: message.subject,
                fromAddress: message.fromAddress,
                receivedAt: message.receivedAt,
              },
            }
          : { availability: 'unavailable' },
      );
    }
    for (const actionId of suggested.unavailableActionIds) {
      resolutions.set(actionId, { availability: 'unavailable' });
    }
    return resolutions;
  }

  private async resolveSuggestedSources(
    userId: string,
    candidates: readonly EmailSourceCandidate[],
  ): Promise<SuggestedSourceResolution> {
    const suggested = candidates.filter(
      (action) => action.originType === AI_ACTION_ORIGIN_TYPE.SUGGESTION,
    );
    const resolution: SuggestedSourceResolution = {
      messageIdByAction: new Map(),
      unavailableActionIds: new Set(),
    };
    if (suggested.length === 0) {
      return resolution;
    }
    const suggestionIds = [
      ...new Set(suggested.map((action) => action.originReference)),
    ];
    const suggestions = await this.prisma.aiProactiveSuggestion.findMany({
      where: { userId, id: { in: suggestionIds } },
      select: { id: true, signalId: true, signalType: true },
    });
    const signalIds = [
      ...new Set(suggestions.map((suggestion) => suggestion.signalId)),
    ];
    const signals = await this.findSignals(userId, signalIds);
    const suggestionById = new Map(
      suggestions.map((suggestion) => [suggestion.id, suggestion]),
    );
    const signalById = new Map(signals.map((signal) => [signal.id, signal]));
    for (const action of suggested) {
      const suggestion = suggestionById.get(action.originReference);
      if (!suggestion) {
        continue;
      }
      const signal = signalById.get(suggestion.signalId);
      if (!signal) {
        if (isEmailDerivedSignalType(suggestion.signalType)) {
          resolution.unavailableActionIds.add(action.id);
        }
        continue;
      }
      if (signal.sourceType === EMAIL_MESSAGE_SOURCE_TYPE) {
        resolution.messageIdByAction.set(action.id, signal.sourceId);
      }
    }
    return resolution;
  }

  private async findSignals(
    userId: string,
    signalIds: readonly string[],
  ): Promise<SignalSourceRow[]> {
    if (signalIds.length === 0) {
      return [];
    }
    return this.prisma.aiSignal.findMany({
      where: { userId, id: { in: [...signalIds] } },
      select: { id: true, sourceType: true, sourceId: true },
    });
  }

  private async findMessages(
    userId: string,
    messageIds: readonly string[],
  ): Promise<EmailMessageRefRow[]> {
    const uniqueIds = [...new Set(messageIds)];
    if (uniqueIds.length === 0) {
      return [];
    }
    return this.prisma.aiEmailMessage.findMany({
      where: { userId, id: { in: uniqueIds } },
      select: {
        id: true,
        subject: true,
        fromAddress: true,
        receivedAt: true,
      },
    });
  }
}
