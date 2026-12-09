import { Injectable } from '@nestjs/common';
import { AI_DATA_BRANCHES, AiMemoriesService } from '@personal-os/intelligence';
import type { DataBranchDescriptor } from '@personal-os/users';
import {
  branchDescriptorsFrom,
  runForRequestedBranch,
  type DataBranchWiper,
} from '../data-branch-wiper';

const AI_MEMORIES_BRANCH = 'ai.memories';

@Injectable()
export class AiMemoriesDataBranchWiper implements DataBranchWiper {
  constructor(private readonly memories: AiMemoriesService) {}

  dataBranches(): readonly DataBranchDescriptor[] {
    return branchDescriptorsFrom(AI_DATA_BRANCHES, AI_MEMORIES_BRANCH);
  }

  countDataBranches(
    userId: string,
    branchIds: readonly string[],
  ): Promise<Record<string, number>> {
    return runForRequestedBranch(AI_MEMORIES_BRANCH, branchIds, () =>
      this.memories.countForUser(userId),
    );
  }

  wipeDataBranches(
    userId: string,
    branchIds: readonly string[],
  ): Promise<Record<string, number>> {
    return runForRequestedBranch(AI_MEMORIES_BRANCH, branchIds, () =>
      this.memories.wipeForUser(userId),
    );
  }
}
