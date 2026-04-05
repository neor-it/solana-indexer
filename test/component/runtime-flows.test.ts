import { beforeEach, describe, expect, it, vi } from "vitest";

describe("runtime flows", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("processes transactions through the current transaction processor", async () => {
    const { TransactionProcessorService } = await import(
      "@/modules/indexer/services/transaction-processor.service.js"
    );

    const ensureReadModelTables = vi.fn().mockResolvedValue(undefined);
    const insertInstructionRow = vi.fn().mockResolvedValue(undefined);
    const insertAccountRow = vi.fn().mockResolvedValue(undefined);
    const upsertLastProcessedSlot = vi.fn().mockResolvedValue(undefined);
    const processLog = vi.fn();

    const service = new TransactionProcessorService(
      {
        transaction: () => ({
          execute: async (callback: (trx: object) => Promise<void>) => callback({ trx: true }),
        }),
      } as never,
      { log: processLog } as never,
      { getProgramId: () => "program-1" } as never,
      { ensureReadModelTables } as never,
      { insertAccountRow, insertInstructionRow } as never,
      { upsertLastProcessedSlot } as never,
      {
        fetch: vi.fn().mockResolvedValue({
          accountKeys: ["signer-1", "program-1", "vault-1"],
          processedSlot: 88n,
          response: {
            transaction: {
              message: {
                accountKeys: ["signer-1", "program-1", "vault-1"],
                header: {
                  numReadonlySignedAccounts: 0,
                  numReadonlyUnsignedAccounts: 1,
                  numRequiredSignatures: 1,
                },
              },
            },
          },
          signature: "sig-1",
          signer: "signer-1",
          transactionInstructions: [{ accounts: [2], data: "ix", programIdIndex: 1, stackHeight: null }],
          writableLoadedAddresses: [],
        }),
      } as never,
      {
        decode: vi
          .fn()
          .mockReturnValueOnce({ data: { amount: "1" }, name: "deposit" })
          .mockReturnValueOnce({ data: { amount: "2" }, name: "withdraw" }),
      } as never,
      {
        extractWritableAccounts: vi.fn().mockReturnValue(["vault-1"]),
        fetchDecodedWritableAccounts: vi.fn().mockResolvedValue([
          { data: { authority: "signer-1" }, name: "VaultAccount", pubkey: "vault-1" },
        ]),
      } as never,
    );

    await expect(service.process("sig-1")).resolves.toBe(true);
    expect(ensureReadModelTables).toHaveBeenCalledTimes(1);
    expect(insertInstructionRow).toHaveBeenCalledTimes(1);
    expect(insertAccountRow).toHaveBeenCalledTimes(1);
    expect(upsertLastProcessedSlot).toHaveBeenCalledWith("program-1", 88n, { trx: true });
    expect(processLog).toHaveBeenCalledWith(
      "Processed sig-1 with 1 instructions and 1 account snapshots",
      "TransactionProcessorService",
    );
  });

  it("runs backfill, realtime, and runtime startup against current service boundaries", async () => {
    const { BackfillService } = await import("@/modules/indexer/services/backfill.service.js");
    const { RealtimeService } = await import("@/modules/indexer/services/realtime.service.js");
    const { IndexerRuntimeService } = await import(
      "@/modules/indexer/services/indexer-runtime.service.js"
    );

    const logger = { log: vi.fn() };
    const backfillProcessor = { process: vi.fn().mockResolvedValue(true) };
    const backfill = new BackfillService(
      logger as never,
      { getProgramId: () => "program-1" } as never,
      {
        loadCheckpointAndTip: vi.fn().mockResolvedValue({
          currentSlot: 4n,
          latestProcessedSlot: 1n,
        }),
      } as never,
      {
        getSignaturesToProcess: vi.fn().mockResolvedValue([
          { signature: "sig-2", slot: 2n },
          { signature: "sig-3", slot: 3n },
        ]),
      } as never,
      backfillProcessor as never,
    );

    await backfill.runBySlotRange(1n, 3n);
    await backfill.runBySignatures(["sig-4", "sig-5"]);
    await backfill.runFromCheckpointToTip();
    expect(backfillProcessor.process.mock.calls.map(([signature]) => signature)).toEqual([
      "sig-2",
      "sig-3",
      "sig-4",
      "sig-5",
      "sig-2",
      "sig-3",
    ]);

    const unsubscribe = vi.fn().mockResolvedValue(undefined);
    const liveProcessor = {
      process: vi.fn().mockImplementation(async (signature: string) => {
        if (signature === "sig-live-2") {
          controller.abort();
        }
        return true;
      }),
    };
    const controller = new AbortController();
    const realtime = new RealtimeService(
      logger as never,
      { getProgramId: () => "program-1" } as never,
      {
        subscribeToLogs: vi.fn().mockImplementation(async (_programId, onMessage) => {
          queueMicrotask(async () => {
            await onMessage({ err: null, logs: [], signature: "sig-live-1", slot: 10n });
            await onMessage({ err: null, logs: [], signature: "sig-live-1", slot: 11n });
            await onMessage({ err: null, logs: [], signature: "sig-live-2", slot: 12n });
          });
          return { unsubscribe };
        }),
      } as never,
      {
        runFromCheckpointToTip: vi.fn().mockResolvedValue(undefined),
      } as never,
      liveProcessor as never,
    );

    await realtime.run(controller.signal);
    expect(liveProcessor.process.mock.calls.map(([signature]) => signature)).toEqual([
      "sig-live-1",
      "sig-live-2",
    ]);
    expect(unsubscribe).toHaveBeenCalledTimes(1);

    const runtime = new IndexerRuntimeService(
      {
        getAppMode: () => "indexer",
        getIndexerRuntimeConfig: () => ({ kind: "backfill-signatures", signatures: ["sig-a"] }),
      } as never,
      logger as never,
      {
        getProgramDefinitionRepository: () => ({
          upsert: vi.fn().mockResolvedValue(undefined),
        }),
        migrateToLatest: vi.fn().mockResolvedValue(undefined),
      } as never,
      {
        getIdl: () => ({ instructions: [] }),
        getProgramId: () => "program-1",
      } as never,
      {
        ensureReadModelTables: vi.fn().mockResolvedValue(undefined),
      } as never,
      {
        runBySignatures: vi.fn().mockResolvedValue(undefined),
        runBySlotRange: vi.fn().mockResolvedValue(undefined),
      } as never,
      {
        run: vi.fn().mockResolvedValue(undefined),
      } as never,
    );

    await runtime.start();
    runtime.onApplicationShutdown();
    expect(logger.log).toHaveBeenCalledWith(
      "Indexer runtime initialized for program-1 in backfill-signatures mode",
      "IndexerRuntimeService",
    );
  });
});
