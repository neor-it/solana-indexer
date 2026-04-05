import { Inject, Injectable } from "@nestjs/common";

import type { CheckpointAndTip, SlotRangeOptions } from "../indexer.types.js";
import { IndexerCheckpointRepository } from "../../../infrastructure/repositories/indexer-checkpoint.repository.js";
import { SolanaService } from "../../solana/services/solana.service.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";

@Injectable()
export class CheckpointService {
  public constructor(
    @Inject(IndexerCheckpointRepository)
    private readonly checkpoints: IndexerCheckpointRepository,
    @Inject(SolanaService)
    private readonly solana: SolanaService,
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
  ) {}

  public async loadCheckpointAndTip(options: SlotRangeOptions = {}): Promise<CheckpointAndTip> {
    const programId = this.programs.getProgramId();
    const [storedLatestProcessedSlot, currentRpcSlot] = await Promise.all([
      this.checkpoints.getLastProcessedSlot(programId),
      this.solana.getCurrentSlot(),
    ]);

    const latestProcessedSlot = options.slotFrom ?? storedLatestProcessedSlot ?? 0n;
    const currentSlot = options.slotTo ?? currentRpcSlot;

    if (latestProcessedSlot > currentSlot) {
      throw new Error(
        `Invalid slot range: slot-from (${latestProcessedSlot.toString()}) must be less than or equal to slot-to (${currentSlot.toString()})`,
      );
    }

    return {
      currentSlot,
      latestProcessedSlot,
    };
  }
}
