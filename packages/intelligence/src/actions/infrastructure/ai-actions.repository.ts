import { Injectable } from '@nestjs/common';
import type { AiActionPolicy, AiActionStatus } from '@personal-os/database';
import { Prisma, PrismaService } from '@personal-os/database';
import type {
  AiActionListFilters,
  AiActionListQuery,
  AiActionListState,
} from '../application/ai-action-list';
import { AI_ACTION_ORIGIN_TYPE } from '../application/ai-action-origin';
import type { AiActionSummary } from '../application/ai-action-retention';

/** Traducción del estado que ve el dueño a las filas de `ai_actions`. */
const ACTION_STATE_WHERE: Record<AiActionListState, Prisma.AiActionWhereInput> =
  {
    pending: { status: 'PENDING' },
    applied: { status: 'SUCCESS', undoneAt: null },
    failed: { status: 'FAILED' },
    cancelled: { status: 'CANCELLED' },
    undone: { undoneAt: { not: null } },
  };

function actionDateFilter(
  query: AiActionListFilters,
): Prisma.DateTimeFilter<'AiAction'> | null {
  if (!query.from && !query.to) {
    return null;
  }
  return {
    ...(query.from ? { gte: query.from } : {}),
    ...(query.to ? { lte: query.to } : {}),
  };
}

@Injectable()
export class AiActionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: {
    originType?: string;
    originReference?: string;
    conversationId?: string;
    userId: string;
    actionType: string;
    targetModule: string;
    actionVersion?: number;
    groupId?: string;
    payload: Record<string, unknown>;
    policy: AiActionPolicy;
    policyVersion: string;
    argumentDigest: string;
    status?: AiActionStatus;
    result?: Record<string, unknown>;
    preview?: Record<string, unknown>;
    provider?: string;
    model?: string;
  }) {
    return this.prisma.aiAction.create({
      data: {
        originType: data.originType ?? AI_ACTION_ORIGIN_TYPE.DEFAULT,
        originReference: data.originReference,
        conversationId: data.conversationId,
        userId: data.userId,
        actionType: data.actionType,
        targetModule: data.targetModule,
        actionVersion: data.actionVersion,
        groupId: data.groupId,
        payload: data.payload as Prisma.InputJsonValue,
        preview: data.preview
          ? (data.preview as Prisma.InputJsonValue)
          : undefined,
        provider: data.provider,
        model: data.model,
        policy: data.policy,
        policyVersion: data.policyVersion,
        argumentDigest: data.argumentDigest,
        status: data.status ?? 'PENDING',
        executedAt:
          data.status &&
          ['RUNNING', 'SUCCESS', 'FAILED', 'CANCELLED'].includes(data.status)
            ? new Date()
            : undefined,
        result: data.result
          ? (data.result as Prisma.InputJsonValue)
          : undefined,
      },
    });
  }

  findById(id: string, userId: string) {
    return this.prisma.aiAction.findFirst({
      where: { id, userId },
    });
  }

  findClaimedForExecution(input: {
    id: string;
    userId: string;
    actionType: string;
    policy: AiActionPolicy;
    policyVersion: string;
    argumentDigest: string;
  }) {
    return this.prisma.aiAction.findFirst({
      where: {
        id: input.id,
        userId: input.userId,
        actionType: input.actionType,
        status: 'RUNNING',
        policy: input.policy,
        policyVersion: input.policyVersion,
        argumentDigest: input.argumentDigest,
      },
    });
  }

  listForUser(userId: string, query: AiActionListQuery) {
    const dateFilter = actionDateFilter(query);
    const conditions: Prisma.AiActionWhereInput[] = [];
    if (dateFilter) {
      conditions.push({ createdAt: dateFilter });
    }
    if (query.after) {
      conditions.push({
        OR: [
          { createdAt: { lt: query.after.createdAt } },
          { createdAt: query.after.createdAt, id: { lt: query.after.id } },
        ],
      });
    }
    return this.prisma.aiAction.findMany({
      where: {
        userId,
        ...(query.module ? { targetModule: query.module } : {}),
        ...(query.state ? ACTION_STATE_WHERE[query.state] : {}),
        ...(conditions.length > 0 ? { AND: conditions } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      // Una fila de más para saber si hay página siguiente.
      take: query.limit + 1,
    });
  }

  countForUser(userId: string) {
    return this.prisma.aiAction.count({ where: { userId } });
  }

  async wipeForUser(userId: string): Promise<number> {
    const { count } = await this.prisma.aiAction.deleteMany({
      where: { userId },
    });
    return count;
  }

  /** Acciones que ya pasaron la retención y todavía no se resumieron. */
  listPendingRedaction({ cutoff, take }: { cutoff: Date; take: number }) {
    return this.prisma.aiAction.findMany({
      where: { createdAt: { lt: cutoff }, redactedAt: null },
      select: { id: true, result: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take,
    });
  }

  /**
   * Deja la acción como resumen: conserva tipo, fecha y resultado, y borra el
   * antes, el después y las referencias que podían traer datos de correo.
   */
  async redactSummary({
    ids,
    summary,
    redactedAt,
  }: {
    ids: readonly string[];
    summary: AiActionSummary | null;
    redactedAt: Date;
  }): Promise<number> {
    const { count } = await this.prisma.aiAction.updateMany({
      where: { id: { in: [...ids] }, redactedAt: null },
      data: {
        payload: {},
        result:
          summary === null ? Prisma.DbNull : (summary as Prisma.InputJsonValue),
        undoPayload: Prisma.DbNull,
        argumentDigest: null,
        originReference: null,
        conversationId: null,
        redactedAt,
      },
    });
    return count;
  }

  /**
   * Acciones propuestas desde una conversación, en orden cronológico. El origen
   * guarda `conversacion:invocacion:llamada`, así que el prefijo acota el turno.
   */
  listByConversation(userId: string, conversationId: string) {
    return this.prisma.aiAction.findMany({
      where: {
        userId,
        originType: 'AGENT_CONVERSATION',
        originReference: { startsWith: `${conversationId}:` },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  /**
   * Atomically transitions PENDING → RUNNING for the given owner.
   * Returns the claimed row, or null if already claimed/cancelled/missing.
   */
  async claimForExecution(id: string, userId: string) {
    const now = new Date();
    const result = await this.prisma.aiAction.updateMany({
      where: {
        id,
        status: 'PENDING',
        userId,
      },
      // executedAt marks claim/start so the reaper can age RUNNING rows.
      data: { status: 'RUNNING', executedAt: now, confirmedAt: now },
    });

    if (result.count === 0) {
      return null;
    }

    return this.findById(id, userId);
  }

  /**
   * Atomically transitions PENDING → CANCELLED for the given owner.
   */
  async claimForCancel(id: string, userId: string) {
    const now = new Date();
    const result = await this.prisma.aiAction.updateMany({
      where: {
        id,
        status: 'PENDING',
        userId,
      },
      data: {
        status: 'CANCELLED',
        executedAt: now,
        cancelledAt: now,
      },
    });

    if (result.count === 0) {
      return null;
    }

    return this.findById(id, userId);
  }

  /**
   * Cancela los pasos pendientes del grupo cuando uno falla. Los aplicados, los
   * ya cancelados y el paso que falló no se tocan.
   */
  async cancelPendingInGroup({
    groupId,
    userId,
    exceptActionId,
  }: {
    groupId: string;
    userId: string;
    exceptActionId: string;
  }): Promise<number> {
    const now = new Date();
    const { count } = await this.prisma.aiAction.updateMany({
      where: {
        userId,
        groupId,
        status: 'PENDING',
        id: { not: exceptActionId },
      },
      data: { status: 'CANCELLED', cancelledAt: now, executedAt: now },
    });
    return count;
  }

  updateStatus(
    id: string,
    userId: string,
    status: AiActionStatus,
    result?: Record<string, unknown>,
  ) {
    return this.prisma.aiAction.updateMany({
      where: { id, userId, status: 'RUNNING' },
      data: {
        status,
        result: result ? (result as Prisma.InputJsonValue) : undefined,
        executedAt: ['SUCCESS', 'FAILED', 'CANCELLED'].includes(status)
          ? new Date()
          : undefined,
      },
    });
  }

  /**
   * Marca la acción como deshecha una sola vez, con lo que dejó la inversa.
   * Devuelve null si otra petición ya la había deshecho o ya no estaba aplicada.
   */
  async markUndone({
    id,
    userId,
    undoPayload,
  }: {
    id: string;
    userId: string;
    undoPayload: Record<string, unknown>;
  }) {
    const { count } = await this.prisma.aiAction.updateMany({
      where: { id, userId, status: 'SUCCESS', undoneAt: null },
      data: {
        undoneAt: new Date(),
        undoPayload: undoPayload as Prisma.InputJsonValue,
      },
    });
    if (count === 0) {
      return null;
    }
    return this.findById(id, userId);
  }

  /**
   * Reemplaza la vista previa de una propuesta que sigue pendiente, cuando lo
   * afectado cambió entre la propuesta y la confirmación (#641).
   */
  async replacePreview({
    id,
    userId,
    preview,
  }: {
    id: string;
    userId: string;
    preview: Record<string, unknown>;
  }) {
    const { count } = await this.prisma.aiAction.updateMany({
      where: { id, userId, status: 'PENDING' },
      data: { preview: preview as Prisma.InputJsonValue },
    });
    if (count === 0) {
      return null;
    }
    return this.findById(id, userId);
  }

  /**
   * Cierra una propuesta que ya no se puede aplicar, sin pasar por RUNNING.
   * Devuelve la fila cerrada o null si otra petición la movió antes.
   */
  async failPending({
    id,
    userId,
    error,
  }: {
    id: string;
    userId: string;
    error: string;
  }) {
    const { count } = await this.prisma.aiAction.updateMany({
      where: { id, userId, status: 'PENDING' },
      data: {
        status: 'FAILED',
        result: { ok: false, error },
        executedAt: new Date(),
      },
    });
    if (count === 0) {
      return null;
    }
    return this.findById(id, userId);
  }

  /** Mark RUNNING actions claimed before cutoff as FAILED (crash recovery). */
  async failStaleRunning(claimedBefore: Date): Promise<number> {
    const result = await this.prisma.aiAction.updateMany({
      where: {
        status: 'RUNNING',
        executedAt: { lt: claimedBefore },
      },
      data: {
        status: 'FAILED',
        result: { ok: false, error: 'ACTION_TIMEOUT' },
        executedAt: new Date(),
      },
    });
    return result.count;
  }
}
