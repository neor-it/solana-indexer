import type {
  SolanaCompiledInstruction,
  SolanaMessageHeader,
  SolanaTransactionResponse,
} from "../solana/ports/solana-client.port.js";

export type CheckpointAndTip = {
  currentSlot: bigint;
  latestProcessedSlot: bigint;
};

export type SlotRangeOptions = {
  slotFrom?: bigint;
  slotTo?: bigint;
};

export type SignatureWithSlot = {
  signature: string;
  slot: bigint;
};

export type DecodedInstruction = {
  data: object;
  name: string;
};

export type DecodedAccountSnapshot = {
  data: object;
  name: string;
  pubkey: string;
};

export type TransactionEnvelope = {
  accountKeys: string[];
  allInstructions: SolanaCompiledInstruction[];
  processedSlot: bigint;
  response: SolanaTransactionResponse;
  signature: string;
  signer: string;
  transactionInstructions: SolanaCompiledInstruction[];
  writableLoadedAddresses: string[];
};

export type WritableAccountExtractionInput = {
  accountKeys: readonly string[];
  header: SolanaMessageHeader;
  instructions: readonly Pick<SolanaCompiledInstruction, "accounts">[];
  loadedWritableCount: number;
  staticAccountCount: number;
};
