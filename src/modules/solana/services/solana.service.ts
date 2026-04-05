import { Inject, Injectable } from "@nestjs/common";

import { SOLANA_CLIENT_PORT } from "../ports/solana-client.port.js";
import type {
  SolanaAccountInfo,
  SolanaClientPort,
  SolanaLogMessage,
  SolanaLogsSubscription,
  SolanaSignaturesForAddressOptions,
  SolanaSignatureInfo,
  SolanaTransactionResponse,
} from "../ports/solana-client.port.js";

@Injectable()
export class SolanaService {
  public constructor(@Inject(SOLANA_CLIENT_PORT) private readonly client: SolanaClientPort) {}

  public getCurrentSlot(): Promise<bigint> {
    return this.client.getCurrentSlot();
  }

  public getSignaturesForAddress(
    address: string,
    options?: SolanaSignaturesForAddressOptions,
  ): Promise<SolanaSignatureInfo[]> {
    return this.client.getSignaturesForAddress(address, options);
  }

  public getTransaction(
    signature: string,
    abortSignal?: AbortSignal,
  ): Promise<SolanaTransactionResponse | null> {
    return this.client.getTransaction(signature, {
      abortSignal,
      maxSupportedTransactionVersion: 0,
    });
  }

  public getMultipleAccounts(
    addresses: string[],
    abortSignal?: AbortSignal,
  ): Promise<Array<SolanaAccountInfo | null>> {
    return this.client.getMultipleAccounts(addresses, { abortSignal });
  }

  public subscribeToLogs(
    address: string,
    onMessage: (message: SolanaLogMessage) => void | Promise<void>,
  ): Promise<SolanaLogsSubscription> {
    return this.client.subscribeToLogs(address, onMessage);
  }
}
