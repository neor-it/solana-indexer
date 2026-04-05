import { Inject, Injectable } from "@nestjs/common";

import type { SignatureWithSlot } from "../indexer.types.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";
import { SolanaService } from "../../solana/services/solana.service.js";

@Injectable()
export class SignatureDiscoveryService {
  public constructor(
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
    @Inject(SolanaService)
    private readonly solana: SolanaService,
  ) {}

  public async getSignaturesToProcess({
    abortSignal,
    currentSlot,
    latestProcessedSlot,
  }: {
    abortSignal?: AbortSignal;
    currentSlot: bigint;
    latestProcessedSlot: bigint;
  }): Promise<SignatureWithSlot[]> {
    const signatures: SignatureWithSlot[] = [];
    const programId = this.programs.getProgramId();
    let before: string | undefined;

    while (true) {
      const page = await this.solana.getSignaturesForAddress(programId, {
        abortSignal,
        before,
      });

      if (page.length === 0) {
        break;
      }

      const filteredPage = page
        .filter(
          (signatureWithSlot) =>
            signatureWithSlot.slot > latestProcessedSlot && signatureWithSlot.slot <= currentSlot,
        )
        .map((signatureWithSlot) => ({
          signature: signatureWithSlot.signature,
          slot: signatureWithSlot.slot,
        }));

      signatures.push(...filteredPage);

      const oldest = page[page.length - 1];

      if (!oldest || oldest.slot <= latestProcessedSlot) {
        break;
      }

      before = oldest.signature;
    }

    return signatures.reverse();
  }
}
