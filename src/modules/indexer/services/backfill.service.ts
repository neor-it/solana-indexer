import { Inject, Injectable } from "@nestjs/common";

import { AppLogger } from "../../logging/logger.service.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";
import { CheckpointService } from "./checkpoint.service.js";
import { SignatureDiscoveryService } from "./signature-discovery.service.js";
import { TransactionProcessorService } from "./transaction-processor.service.js";

@Injectable()
export class BackfillService {
  public constructor(
    @Inject(AppLogger) private readonly logger: AppLogger,
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
    @Inject(CheckpointService)
    private readonly checkpoints: CheckpointService,
    @Inject(SignatureDiscoveryService)
    private readonly signatureDiscovery: SignatureDiscoveryService,
    @Inject(TransactionProcessorService)
    private readonly transactionProcessor: TransactionProcessorService,
  ) {}

  public async runBySlotRange(
    fromExclusive: bigint,
    toInclusive: bigint,
    abortSignal?: AbortSignal,
  ): Promise<void> {
    if (fromExclusive >= toInclusive) {
      return;
    }

    const signatures = await this.signatureDiscovery.getSignaturesToProcess({
      abortSignal,
      currentSlot: toInclusive,
      latestProcessedSlot: fromExclusive,
    });

    this.logger.log(
      {
        event: "backfill_signatures_discovered",
        programId: this.programs.getProgramId(),
        signatureCount: signatures.length,
        slotFromExclusive: fromExclusive,
        slotToInclusive: toInclusive,
      },
      "BackfillService",
    );

    for (const signatureWithSlot of signatures) {
      if (abortSignal?.aborted) {
        return;
      }

      await this.transactionProcessor.process(signatureWithSlot.signature, abortSignal);
    }
  }

  public async runBySignatures(
    signatures: readonly string[],
    abortSignal?: AbortSignal,
  ): Promise<void> {
    for (const signature of signatures) {
      if (abortSignal?.aborted) {
        return;
      }

      await this.transactionProcessor.process(signature, abortSignal);
    }
  }

  public async runFromCheckpointToTip(abortSignal?: AbortSignal): Promise<void> {
    const { currentSlot, latestProcessedSlot } = await this.checkpoints.loadCheckpointAndTip();
    await this.runBySlotRange(latestProcessedSlot, currentSlot, abortSignal);
  }
}
