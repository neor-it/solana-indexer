import { Inject, Injectable } from "@nestjs/common";

import type { DecodedAccountSnapshot, WritableAccountExtractionInput } from "../indexer.types.js";
import { AppLogger } from "../../logging/logger.service.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";
import { SolanaService } from "../../solana/services/solana.service.js";

@Injectable()
export class AccountSnapshotService {
  public constructor(
    @Inject(AppLogger) private readonly logger: AppLogger,
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
    @Inject(SolanaService)
    private readonly solana: SolanaService,
  ) {}

  public extractWritableAccounts(input: WritableAccountExtractionInput): string[] {
    const writableAccounts = new Set<string>();

    for (const instruction of input.instructions) {
      for (const accountIndex of instruction.accounts) {
        if (
          !this.isWritableAccountIndex({
            accountIndex,
            header: input.header,
            loadedWritableCount: input.loadedWritableCount,
            staticAccountCount: input.staticAccountCount,
          })
        ) {
          continue;
        }

        const account = input.accountKeys[accountIndex];

        if (account) {
          writableAccounts.add(account);
        }
      }
    }

    return [...writableAccounts];
  }

  public async fetchDecodedWritableAccounts(
    pubkeys: string[],
    abortSignal?: AbortSignal,
  ): Promise<DecodedAccountSnapshot[]> {
    if (pubkeys.length === 0) {
      return [];
    }

    const metadata = this.programs.getMetadata();
    const accounts = await this.solana.getMultipleAccounts(pubkeys, abortSignal);

    return accounts.flatMap((accountInfo, index) => {
      if (!accountInfo || accountInfo.owner !== metadata.programId) {
        return [];
      }

      try {
        const data = Buffer.from(accountInfo.data, "base64");
        const discriminator = data.subarray(0, 8).toString("hex");
        const accountName = metadata.accountDiscriminatorMap.get(discriminator);

        if (!accountName) {
          return [];
        }

        return [
          {
            data: metadata.coder.accounts.decodeAny(data) as object,
            name: accountName,
            pubkey: pubkeys[index] as string,
          },
        ];
      } catch (error) {
        this.logger.warn(
          {
            accountPubkey: pubkeys[index] ?? "unknown",
            err: error instanceof Error ? error : new Error(String(error)),
            event: "writable_account_decode_failed",
          },
          "AccountSnapshotService",
        );
        return [];
      }
    });
  }

  private isWritableAccountIndex({
    accountIndex,
    header,
    loadedWritableCount,
    staticAccountCount,
  }: {
    accountIndex: number;
    header: WritableAccountExtractionInput["header"];
    loadedWritableCount: number;
    staticAccountCount: number;
  }): boolean {
    if (accountIndex < 0) {
      return false;
    }

    if (accountIndex < staticAccountCount) {
      const signedWritableCount = header.numRequiredSignatures - header.numReadonlySignedAccounts;

      if (accountIndex < header.numRequiredSignatures) {
        return accountIndex < signedWritableCount;
      }

      const unsignedAccountIndex = accountIndex - header.numRequiredSignatures;
      const unsignedAccountCount = staticAccountCount - header.numRequiredSignatures;
      const unsignedWritableCount = unsignedAccountCount - header.numReadonlyUnsignedAccounts;

      return unsignedAccountIndex < unsignedWritableCount;
    }

    return accountIndex - staticAccountCount < loadedWritableCount;
  }
}
