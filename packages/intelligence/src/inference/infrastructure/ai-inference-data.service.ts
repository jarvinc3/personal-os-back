import { Injectable } from '@nestjs/common';
import type { DataBranchDescriptor } from '@personal-os/users';
import { PrismaService } from '@personal-os/database';
import { DATA_APP } from '@personal-os/users';

export const AI_DATA_BRANCHES: readonly DataBranchDescriptor[] = [
  {
    id: 'ai.conversations',
    app: DATA_APP.AI,
    label: 'Conversaciones del agente',
    includes: ['mensajes y resúmenes privados del agente'],
    order: 2,
  },
  {
    id: 'ai.inferences',
    app: DATA_APP.AI,
    label: 'Historial de uso de IA',
    includes: [],
    order: 3,
  },
  {
    id: 'ai.actions',
    app: DATA_APP.AI,
    label: 'Acciones del agente',
    includes: ['propuestas, resultado y estado de ejecución'],
    order: 4,
  },
  {
    id: 'ai.viewSuggestions',
    app: DATA_APP.AI,
    label: 'Sugerencias del agente',
    includes: ['etiquetas, prompts y descartes por vista'],
    order: 5,
  },
  {
    id: 'ai.memories',
    app: DATA_APP.AI,
    label: 'Datos que el agente recuerda',
    includes: ['frases confirmadas y propuestas pendientes'],
    order: 6,
  },
];

@Injectable()
export class AiInferenceDataService {
  constructor(private readonly prisma: PrismaService) {}

  async countForUser(userId: string): Promise<number> {
    return this.prisma.aiInference.count({ where: { userId } });
  }

  async wipeForUser(userId: string): Promise<number> {
    const { count } = await this.prisma.aiInference.deleteMany({
      where: { userId },
    });
    return count;
  }
}
