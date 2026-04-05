import { Inject, Injectable } from "@nestjs/common";

import { AppLogger } from "../../logging/logger.service.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";
import { SolanaService } from "../../solana/services/solana.service.js";
import { BackfillService } from "./backfill.service.js";
import { TransactionProcessorService } from "./transaction-processor.service.js";

@Injectable()
export class RealtimeService {
  public constructor(
    @Inject(AppLogger) private readonly logger: AppLogger,
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
    @Inject(SolanaService)
    private readonly solana: SolanaService,
    @Inject(BackfillService)
    private readonly backfill: BackfillService,
    @Inject(TransactionProcessorService)
    private readonly transactionProcessor: TransactionProcessorService,
  ) {}

  public async run(abortSignal: AbortSignal): Promise<void> {
    const recentLiveSignatures = new Set<string>();
    const recentLiveSignatureQueue: string[] = [];
    const maxRecentLiveSignatures = 10_000;
    const programId = this.programs.getProgramId();

    while (!abortSignal.aborted) {
      await this.backfill.runFromCheckpointToTip(abortSignal);

      if (abortSignal.aborted) {
        break;
      }

      const subscription = await this.solana.subscribeToLogs(programId, async (message) => {
        if (abortSignal.aborted) {
          return;
        }

        if (recentLiveSignatures.has(message.signature)) {
          return;
        }

        recentLiveSignatures.add(message.signature);
        recentLiveSignatureQueue.push(message.signature);

        if (recentLiveSignatureQueue.length > maxRecentLiveSignatures) {
          const evicted = recentLiveSignatureQueue.shift();

          if (evicted) {
            recentLiveSignatures.delete(evicted);
          }
        }

        await this.transactionProcessor.process(message.signature, abortSignal);
      });

      try {
        await new Promise<void>((resolve, reject) => {
          abortSignal.addEventListener("abort", () => resolve(), {
            once: true,
          });
          const heartbeat = setInterval(() => {
            if (abortSignal.aborted) {
              clearInterval(heartbeat);
              resolve();
            }
          }, 1_000);

          Promise.resolve()
            .catch(reject)
            .finally(() => clearInterval(heartbeat));
        });
      } finally {
        await subscription.unsubscribe();
      }
    }

    this.logger.log(
      {
        event: "realtime_loop_stopped",
        programId,
      },
      "RealtimeService",
    );
  }
}
