export const SOLANA_CLIENT_PORT = Symbol("SOLANA_CLIENT_PORT");

export type SolanaCommitment = "processed" | "confirmed" | "finalized";

export type SolanaAccountInfo = {
  data: string;
  encoding: "base64";
  executable: boolean;
  lamports: number;
  owner: string;
  rentEpoch: bigint;
  space: number | null;
};

export type SolanaCompiledInstruction = {
  accounts: number[];
  data: string;
  programIdIndex: number;
  stackHeight: number | null;
};

export type SolanaLoadedAddresses = {
  readonly: string[];
  writable: string[];
};

export type SolanaLogMessage = {
  err: object | string | null;
  logs: string[];
  signature: string;
  slot: bigint;
};

export type SolanaMessageHeader = {
  numReadonlySignedAccounts: number;
  numReadonlyUnsignedAccounts: number;
  numRequiredSignatures: number;
};

export type SolanaSignaturesForAddressOptions = {
  abortSignal?: AbortSignal;
  before?: string;
  commitment?: SolanaCommitment;
  limit?: number;
  until?: string;
};

export type SolanaSignatureInfo = {
  blockTime: number | null;
  confirmationStatus: string | null;
  err: object | string | null;
  memo: string | null;
  signature: string;
  slot: bigint;
};

export type SolanaTransactionMeta = {
  err: object | string | null;
  innerInstructions: Array<{
    index: number;
    instructions: SolanaCompiledInstruction[];
  }>;
  loadedAddresses: SolanaLoadedAddresses;
  logMessages: string[];
};

export type SolanaTransactionResponse = {
  blockTime: number | null;
  meta: SolanaTransactionMeta | null;
  slot: bigint;
  transaction: {
    message: {
      accountKeys: string[];
      header: SolanaMessageHeader;
      instructions: SolanaCompiledInstruction[];
    };
    signatures: string[];
  };
};

export type SolanaTransactionOptions = {
  abortSignal?: AbortSignal;
  commitment?: SolanaCommitment;
  maxSupportedTransactionVersion?: number;
};

export type SolanaLogsSubscription = {
  unsubscribe(): Promise<void>;
};

export interface SolanaClientPort {
  getCurrentSlot(options?: { commitment?: SolanaCommitment }): Promise<bigint>;
  getMultipleAccounts(
    addresses: string[],
    options?: { abortSignal?: AbortSignal; commitment?: SolanaCommitment },
  ): Promise<Array<SolanaAccountInfo | null>>;
  getSignaturesForAddress(
    address: string,
    options?: SolanaSignaturesForAddressOptions,
  ): Promise<SolanaSignatureInfo[]>;
  getTransaction(
    signature: string,
    options?: SolanaTransactionOptions,
  ): Promise<SolanaTransactionResponse | null>;
  subscribeToLogs(
    address: string,
    onMessage: (message: SolanaLogMessage) => void | Promise<void>,
    options?: { commitment?: SolanaCommitment },
  ): Promise<SolanaLogsSubscription>;
}
