import { Inject, Injectable } from "@nestjs/common";

import type { TransactionEnvelope } from "../indexer.types.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";
import { SolanaService } from "../../solana/services/solana.service.js";

@Injectable()
export class TransactionFetchService {
  public constructor(
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
    @Inject(SolanaService)
    private readonly solana: SolanaService,
  ) {}

  public async fetch(
    signature: string,
    abortSignal?: AbortSignal,
  ): Promise<TransactionEnvelope | null> {
    const response = await this.solana.getTransaction(signature, abortSignal);

    if (!response) {
      return null;
    }

    const signer = response.transaction.message.accountKeys[0];

    if (!signer) {
      throw new Error(`Missing signer for transaction ${signature}`);
    }

    const staticKeys = response.transaction.message.accountKeys;
    const writableLoadedAddresses = response.meta?.loadedAddresses.writable ?? [];
    const readonlyLoadedAddresses = response.meta?.loadedAddresses.readonly ?? [];
    const accountKeys = [...staticKeys, ...writableLoadedAddresses, ...readonlyLoadedAddresses];
    const allInstructions = [
      ...response.transaction.message.instructions,
      ...(response.meta?.innerInstructions.flatMap((group) => group.instructions) ?? []),
    ];
    const transactionInstructions = allInstructions.filter((instruction) => {
      const programAddress = accountKeys[instruction.programIdIndex];
      return programAddress === this.programs.getProgramId();
    });

    return {
      accountKeys,
      allInstructions: transactionInstructions,
      processedSlot: response.slot,
      response,
      signature,
      signer,
      transactionInstructions,
      writableLoadedAddresses,
    };
  }
}
