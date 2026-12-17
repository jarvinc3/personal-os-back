import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QueueNames } from '@personal-os/core';
import { AiSignalRouter } from './ai-signal-router';

type RouteJob = { signalId: string; userId: string };

@Injectable()
@Processor(QueueNames.AI_SIGNAL_ROUTING)
export class AiSignalRoutingProcessor extends WorkerHost {
  constructor(private readonly router: AiSignalRouter) {
    super();
  }

  async process(job: Job<RouteJob>): Promise<void> {
    await this.router.route(job.data);
  }
}
