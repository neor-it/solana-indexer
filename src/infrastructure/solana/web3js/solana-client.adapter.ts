import { Inject, Injectable } from "@nestjs/common";
import {
  type CompiledInstruction,
  Connection,
  type Commitment,
  type Finality,
  type MessageCompiledInstruction,
  PublicKey,
} from "@solana/web3.js";
import type { OnModuleDestroy } from "@nestjs/common";
import type { VersionedTransactionResponse } from "@solana/web3.js";

import { AppConfigService } from "../../../modules/config/config.service.js";
import { AppLogger } from "../../../modules/logging/logger.service.js";
import type {
  SolanaAccountInfo,
  SolanaClientPort,
  SolanaCommitment,
  SolanaCompiledInstruction,
  SolanaLogMessage,
  SolanaLogsSubscription,
  SolanaSignatureInfo,
  SolanaSignaturesForAddressOptions,
  SolanaTransactionOptions,
  SolanaTransactionResponse,
} from "../../../modules/solana/ports/solana-client.port.js";

const RETRY_BASE_DELAY_MS = 250;
const RETRY_MAX_ATTEMPTS = 5;
const RETRY_MAX_DELAY_MS = 4_000;

const isAbortError = (error: unknown) =>
  error instanceof Error &&
  (error.name === "AbortError" || error.message === "This operation was aborted");

const toCommitment = (commitment?: SolanaCommitment): Commitment | undefined => commitment;

const toFinality = (commitment?: SolanaCommitment): Finality | undefined => {
  if (commitment === "processed") {
    return "confirmed";
  }

  return commitment;
};

const sleep = (ms: number, abortSignal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (abortSignal?.aborted) {
      reject(abortSignal.reason ?? new Error("Operation aborted"));
      return;
    }

    const timer = setTimeout(() => {
      if (abortSignal) {
        abortSignal.removeEventListener("abort", onAbort);
      }
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      if (abortSignal) {
        abortSignal.removeEventListener("abort", onAbort);
        reject(abortSignal.reason ?? new Error("Operation aborted"));
        return;
      }

      reject(new Error("Operation aborted"));
    };

    abortSignal?.addEventListener("abort", onAbort, { once: true });
  });

@Injectable()
export class Web3JsSolanaClientAdapter implements SolanaClientPort, OnModuleDestroy {
  private readonly connection: Connection;
  private readonly subscriptionIds = new Set<number>();

  public constructor(
    @Inject(AppConfigService) config: AppConfigService,
    @Inject(AppLogger) private readonly logger: AppLogger,
  ) {
    this.connection = new Connection(config.getRpcUrl(), {
      commitment: "confirmed",
      wsEndpoint: config.getWsUrl(),
    });
  }

  public async onModuleDestroy(): Promise<void> {
    await Promise.all(
      [...this.subscriptionIds].map(async (subscriptionId) => {
        await this.connection.removeOnLogsListener(subscriptionId);
        this.subscriptionIds.delete(subscriptionId);
      }),
    );
  }

  public async getCurrentSlot(options?: { commitment?: SolanaCommitment }): Promise<bigint> {
    const slot = await this.retry("getCurrentSlot", () =>
      this.connection.getSlot(toCommitment(options?.commitment)),
    );

    return BigInt(slot);
  }

  public async getMultipleAccounts(
    addresses: string[],
    options?: { abortSignal?: AbortSignal; commitment?: SolanaCommitment },
  ): Promise<Array<SolanaAccountInfo | null>> {
    const accounts = await this.retry(
      "getMultipleAccounts",
      () =>
        this.connection.getMultipleAccountsInfo(
          addresses.map((address) => new PublicKey(address)),
          toCommitment(options?.commitment),
        ),
      options?.abortSignal,
    );

    return accounts.map((account) => {
      if (!account) {
        return null;
      }

      return {
        data: account.data.toString("base64"),
        encoding: "base64",
        executable: account.executable,
        lamports: account.lamports,
        owner: account.owner.toBase58(),
        rentEpoch: BigInt(account.rentEpoch ?? 0),
        space: account.data.length,
      };
    });
  }

  public async getSignaturesForAddress(
    address: string,
    options?: SolanaSignaturesForAddressOptions,
  ): Promise<SolanaSignatureInfo[]> {
    const signatures = await this.retry(
      "getSignaturesForAddress",
      () =>
        this.connection.getSignaturesForAddress(
          new PublicKey(address),
          {
            before: options?.before,
            limit: options?.limit,
            until: options?.until,
          },
          toFinality(options?.commitment),
        ),
      options?.abortSignal,
    );

    return signatures.map((signature) => ({
      blockTime: signature.blockTime ?? null,
      confirmationStatus: signature.confirmationStatus ?? null,
      err: signature.err ? JSON.parse(JSON.stringify(signature.err)) : null,
      memo: signature.memo,
      signature: signature.signature,
      slot: BigInt(signature.slot),
    }));
  }

  public async getTransaction(
    signature: string,
    options?: SolanaTransactionOptions,
  ): Promise<SolanaTransactionResponse | null> {
    const response = await this.retry(
      "getTransaction",
      () =>
        this.connection.getTransaction(signature, {
          commitment: toFinality(options?.commitment),
          maxSupportedTransactionVersion: options?.maxSupportedTransactionVersion ?? 0,
        }),
      options?.abortSignal,
    );

    if (!response) {
      return null;
    }

    return this.mapTransactionResponse(response);
  }

  public async subscribeToLogs(
    address: string,
    onMessage: (message: SolanaLogMessage) => void | Promise<void>,
    options?: { commitment?: SolanaCommitment },
  ): Promise<SolanaLogsSubscription> {
    const subscriptionId = this.connection.onLogs(
      new PublicKey(address),
      (logs, context) => {
        void Promise.resolve(
          onMessage({
            err: logs.err ? JSON.parse(JSON.stringify(logs.err)) : null,
            logs: logs.logs,
            signature: logs.signature,
            slot: BigInt(context.slot),
          }),
        ).catch((error: unknown) => {
          this.logger.error(
            {
              address,
              err: error instanceof Error ? error : new Error(this.stringifyError(error)),
              event: "log_subscription_callback_failed",
            },
            "Web3JsSolanaClientAdapter",
          );
        });
      },
      toCommitment(options?.commitment),
    );

    this.subscriptionIds.add(subscriptionId);

    return {
      unsubscribe: async () => {
        if (!this.subscriptionIds.has(subscriptionId)) {
          return;
        }

        await this.connection.removeOnLogsListener(subscriptionId);
        this.subscriptionIds.delete(subscriptionId);
      },
    };
  }

  private mapTransactionResponse(
    response: VersionedTransactionResponse,
  ): SolanaTransactionResponse {
    return {
      blockTime: response.blockTime ?? null,
      meta: response.meta
        ? {
            err: response.meta.err ? JSON.parse(JSON.stringify(response.meta.err)) : null,
            innerInstructions: (response.meta.innerInstructions ?? []).map((group) => ({
              index: group.index,
              instructions: group.instructions.map((instruction) =>
                this.mapInnerInstruction(instruction),
              ),
            })),
            loadedAddresses: {
              readonly: (response.meta.loadedAddresses?.readonly ?? []).map((key) =>
                key.toBase58(),
              ),
              writable: (response.meta.loadedAddresses?.writable ?? []).map((key) =>
                key.toBase58(),
              ),
            },
            logMessages: response.meta.logMessages ?? [],
          }
        : null,
      slot: BigInt(response.slot),
      transaction: {
        message: {
          accountKeys: response.transaction.message.staticAccountKeys.map((key) => key.toBase58()),
          header: {
            numReadonlySignedAccounts:
              response.transaction.message.header.numReadonlySignedAccounts,
            numReadonlyUnsignedAccounts:
              response.transaction.message.header.numReadonlyUnsignedAccounts,
            numRequiredSignatures: response.transaction.message.header.numRequiredSignatures,
          },
          instructions: response.transaction.message.compiledInstructions.map((instruction) =>
            this.mapCompiledInstruction(instruction),
          ),
        },
        signatures: response.transaction.signatures.map((signature) => String(signature)),
      },
    };
  }

  private mapCompiledInstruction(
    instruction: MessageCompiledInstruction,
  ): SolanaCompiledInstruction {
    return {
      accounts: [...instruction.accountKeyIndexes],
      data: Buffer.from(instruction.data).toString("base64"),
      programIdIndex: instruction.programIdIndex,
      stackHeight:
        "stackHeight" in instruction && typeof instruction.stackHeight === "number"
          ? instruction.stackHeight
          : null,
    };
  }

  private mapInnerInstruction(instruction: CompiledInstruction): SolanaCompiledInstruction {
    return {
      accounts: [...instruction.accounts],
      data: instruction.data,
      programIdIndex: instruction.programIdIndex,
      stackHeight: null,
    };
  }

  private async retry<T>(
    operationName: string,
    operation: () => Promise<T>,
    abortSignal?: AbortSignal,
  ): Promise<T> {
    let attempt = 0;

    while (true) {
      if (abortSignal?.aborted) {
        throw abortSignal.reason ?? new Error("Operation aborted");
      }

      try {
        return await operation();
      } catch (error) {
        if (isAbortError(error) || abortSignal?.aborted) {
          throw error;
        }

        attempt += 1;

        if (attempt >= RETRY_MAX_ATTEMPTS) {
          throw error;
        }

        const delayMs = Math.min(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1), RETRY_MAX_DELAY_MS);

        this.logger.warn(
          {
            attempt,
            delayMs,
            event: "rpc_retry_scheduled",
            maxAttempts: RETRY_MAX_ATTEMPTS,
            operationName,
          },
          "Web3JsSolanaClientAdapter",
        );

        await sleep(delayMs, abortSignal);
      }
    }
  }

  private stringifyError(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    return typeof error === "string" ? error : JSON.stringify(error);
  }
}
