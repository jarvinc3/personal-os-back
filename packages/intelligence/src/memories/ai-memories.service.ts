import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AiMemory } from '@personal-os/database';
import { PrismaService } from '@personal-os/database';
import {
  isMemoryUnused,
  MAX_CONFIRMED_MEMORIES,
  MEMORY_CONTEXT_LIMIT,
  memoryContentError,
  normalizeMemoryContent,
} from './ai-memory-rules';

export type AiMemoryStatus = 'PENDING' | 'CONFIRMED';

/** Propuesta de memoria con su fecha, para agruparla en el turno del chat. */
export type AiMemoryProposal = {
  id: string;
  content: string;
  createdAt: Date;
};

export type AiMemoryView = {
  id: string;
  moduleSlug: string | null;
  content: string;
  confirmed: boolean;
  lastUsedAt: string | null;
  /** Informativa: la memoria sigue activa aunque lleve meses sin usarse. */
  unused: boolean;
  createdAt: string;
  updatedAt: string;
};

function toMemoryView(memory: AiMemory, now: Date): AiMemoryView {
  return {
    id: memory.id,
    moduleSlug: memory.moduleSlug,
    content: memory.content,
    confirmed: memory.confirmed,
    lastUsedAt: memory.lastUsedAt?.toISOString() ?? null,
    unused: isMemoryUnused(memory, now),
    createdAt: memory.createdAt.toISOString(),
    updatedAt: memory.updatedAt.toISOString(),
  };
}

/**
 * Memorias del agente: el dato nace como propuesta, solo se usa cuando el
 * usuario lo confirma y siempre se lee por su cuenta.
 */
@Injectable()
export class AiMemoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list({
    userId,
    moduleSlug,
    status,
  }: {
    userId: string;
    moduleSlug?: string;
    status?: AiMemoryStatus;
  }): Promise<AiMemoryView[]> {
    const memories = await this.prisma.aiMemory.findMany({
      where: {
        userId,
        ...(moduleSlug ? { moduleSlug } : {}),
        ...(status ? { confirmed: status === 'CONFIRMED' } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const now = new Date();
    return memories.map((memory) => toMemoryView(memory, now));
  }

  /** La propuesta del agente: nace sin confirmar y nunca llega al modelo. */
  async propose({
    userId,
    moduleSlug,
    conversationId,
    content,
  }: {
    userId: string;
    moduleSlug: string | null;
    conversationId: string | null;
    content: string;
  }): Promise<AiMemoryView> {
    const normalized = this.validatedContent(content);
    const memory = await this.prisma.aiMemory.create({
      data: {
        userId,
        moduleSlug,
        conversationId,
        content: normalized,
        confirmed: false,
      },
    });
    return toMemoryView(memory, new Date());
  }

  /** Editar el dato es confirmarlo: el usuario lo corrigió y lo dio por bueno. */
  async update(
    userId: string,
    memoryId: string,
    content: string,
  ): Promise<AiMemoryView> {
    const memory = await this.findOwned(userId, memoryId);
    if (!memory.confirmed) {
      await this.assertRoomForConfirmed(userId);
    }
    const updated = await this.prisma.aiMemory.update({
      where: { id: memory.id },
      data: { content: this.validatedContent(content), confirmed: true },
    });
    return toMemoryView(updated, new Date());
  }

  async confirm(userId: string, memoryId: string): Promise<AiMemoryView> {
    const memory = await this.findOwned(userId, memoryId);
    if (memory.confirmed) {
      return toMemoryView(memory, new Date());
    }
    await this.assertRoomForConfirmed(userId);
    const confirmed = await this.prisma.aiMemory.update({
      where: { id: memory.id },
      data: { confirmed: true },
    });
    return toMemoryView(confirmed, new Date());
  }

  /** Descartar borra la propuesta: nunca se guardó como memoria. */
  async discard(userId: string, memoryId: string): Promise<void> {
    await this.remove(userId, memoryId);
  }

  async remove(userId: string, memoryId: string): Promise<void> {
    const memory = await this.findOwned(userId, memoryId);
    await this.prisma.aiMemory.delete({ where: { id: memory.id } });
  }

  /** Una memoria propia o `null` si no existe o es de otra cuenta. */
  async findView(
    userId: string,
    memoryId: string,
  ): Promise<AiMemoryView | null> {
    const memory = await this.prisma.aiMemory.findFirst({
      where: { id: memoryId, userId },
    });
    return memory ? toMemoryView(memory, new Date()) : null;
  }

  /** Deshacer devuelve el dato y su confirmación al estado anterior. */
  async restore({
    userId,
    memoryId,
    content,
    confirmed,
  }: {
    userId: string;
    memoryId: string;
    content: string;
    confirmed: boolean;
  }): Promise<AiMemoryView> {
    const memory = await this.findOwned(userId, memoryId);
    const restored = await this.prisma.aiMemory.update({
      where: { id: memory.id },
      data: { content, confirmed },
    });
    return toMemoryView(restored, new Date());
  }

  /** Propuestas pendientes de una conversación, para pintarlas en el chat. */
  async listPendingForConversation(
    userId: string,
    conversationId: string,
  ): Promise<AiMemoryProposal[]> {
    const memories = await this.prisma.aiMemory.findMany({
      where: { userId, conversationId, confirmed: false },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return memories.map((memory) => ({
      id: memory.id,
      content: memory.content,
      createdAt: memory.createdAt,
    }));
  }

  /**
   * Memorias confirmadas que entran al contexto: las del módulo activo y las
   * generales, las más usadas primero. No escribe: quien las usa marca el uso.
   */
  async contextFor({
    userId,
    moduleSlug,
  }: {
    userId: string;
    moduleSlug: string | null;
  }): Promise<AiMemoryView[]> {
    const memories = await this.prisma.aiMemory.findMany({
      where: {
        userId,
        confirmed: true,
        ...(moduleSlug
          ? { OR: [{ moduleSlug }, { moduleSlug: null }] }
          : { moduleSlug: null }),
      },
      orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
      take: MEMORY_CONTEXT_LIMIT,
    });
    const now = new Date();
    return memories.map((memory) => toMemoryView(memory, now));
  }

  /** Marca el uso de las memorias que entraron al turno. */
  async markUsed(userId: string, memoryIds: readonly string[]): Promise<void> {
    if (memoryIds.length === 0) {
      return;
    }
    await this.prisma.aiMemory.updateMany({
      where: { userId, id: { in: [...memoryIds] } },
      data: { lastUsedAt: new Date() },
    });
  }

  countForUser(userId: string): Promise<number> {
    return this.prisma.aiMemory.count({ where: { userId } });
  }

  async wipeForUser(userId: string): Promise<number> {
    const { count } = await this.prisma.aiMemory.deleteMany({
      where: { userId },
    });
    return count;
  }

  private validatedContent(content: string): string {
    const normalized = normalizeMemoryContent(content);
    const error = memoryContentError(normalized);
    if (error) {
      throw new BadRequestException(error);
    }
    return normalized;
  }

  private async assertRoomForConfirmed(userId: string): Promise<void> {
    const confirmed = await this.prisma.aiMemory.count({
      where: { userId, confirmed: true },
    });
    if (confirmed >= MAX_CONFIRMED_MEMORIES) {
      throw new ConflictException(
        `Solo puedes guardar ${MAX_CONFIRMED_MEMORIES} datos; borra alguno antes de confirmar otro.`,
      );
    }
  }

  private async findOwned(userId: string, memoryId: string): Promise<AiMemory> {
    const memory = await this.prisma.aiMemory.findFirst({
      where: { id: memoryId, userId },
    });
    if (!memory) {
      throw new NotFoundException('Memoria no encontrada');
    }
    return memory;
  }
}
