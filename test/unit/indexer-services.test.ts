import { beforeEach, describe, expect, it, vi } from "vitest";

import { sampleIdl } from "../helpers/sample-idl.js";

const buildProgramMetadata = async () => {
  const { buildAccountDiscriminatorMap, buildDiscriminatorMap, buildTypesMap } = await import(
    "@/modules/program/program.utils.js"
  );

  return {
    accountDiscriminatorMap: buildAccountDiscriminatorMap(sampleIdl as never),
    coder: {
      accounts: {
        decodeAny: vi.fn(() => ({ authority: "owner-1" })),
      },
      instruction: {
        decode: vi.fn(() => ({
          data: { amount: "42" },
          name: "deposit",
        })),
      },
    },
    discriminatorMap: buildDiscriminatorMap(sampleIdl as never),
    idl: sampleIdl,
    programAddress: sampleIdl.address,
    programId: sampleIdl.address,
    typesMap: buildTypesMap(sampleIdl.types as never),
  };
};

describe("indexer service units", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("extracts and decodes writable accounts using current account snapshot rules", async () => {
    const { AccountSnapshotService } = await import(
      "@/modules/indexer/services/account-snapshot.service.js"
    );
    const metadata = await buildProgramMetadata();
    metadata.coder.accounts.decodeAny
      .mockImplementationOnce(() => ({ authority: "owner-1" }))
      .mockImplementationOnce(() => {
        throw new Error("bad account payload");
      });
    const logger = { warn: vi.fn() };
    const accountPayload = Buffer.concat([
      Buffer.from([...metadata.accountDiscriminatorMap.keys()][0]!, "hex"),
      Buffer.from([1, 2]),
    ]).toString("base64");
    const service = new AccountSnapshotService(
      logger as never,
      {
        getMetadata: () => metadata,
      } as never,
      {
        getMultipleAccounts: vi.fn().mockResolvedValue([
          {
            data: accountPayload,
            encoding: "base64",
            executable: false,
            lamports: 1,
            owner: sampleIdl.address,
            rentEpoch: 0n,
            space: 10,
          },
          {
            data: accountPayload,
            encoding: "base64",
            executable: false,
            lamports: 1,
            owner: sampleIdl.address,
            rentEpoch: 0n,
            space: 10,
          },
        ]),
      } as never,
    );

    expect(
      service.extractWritableAccounts({
        accountKeys: ["signer", "readonly", "vault", "loaded"],
        header: {
          numReadonlySignedAccounts: 0,
          numReadonlyUnsignedAccounts: 1,
          numRequiredSignatures: 1,
        },
        instructions: [{ accounts: [0, 1, 2, 3] }],
        loadedWritableCount: 1,
        staticAccountCount: 3,
      }),
    ).toEqual(["signer", "readonly", "loaded"]);

    await expect(service.fetchDecodedWritableAccounts(["acct-1", "acct-2"])).resolves.toEqual([
      {
        data: { authority: "owner-1" },
        name: "VaultAccount",
        pubkey: "acct-1",
      },
    ]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it("loads checkpoints, paginates signatures, decodes instructions, and fetches transactions", async () => {
    const { CheckpointService } = await import("@/modules/indexer/services/checkpoint.service.js");
    const { SignatureDiscoveryService } = await import(
      "@/modules/indexer/services/signature-discovery.service.js"
    );
    const { InstructionDecodeService } = await import(
      "@/modules/indexer/services/instruction-decode.service.js"
    );
    const { TransactionFetchService } = await import(
      "@/modules/indexer/services/transaction-fetch.service.js"
    );

    const checkpoints = new CheckpointService(
      {
        getLastProcessedSlot: vi.fn().mockResolvedValue(5n),
      } as never,
      {
        getCurrentSlot: vi.fn().mockResolvedValue(99n),
      } as never,
      {
        getProgramId: () => sampleIdl.address,
      } as never,
    );
    await expect(checkpoints.loadCheckpointAndTip()).resolves.toEqual({
      currentSlot: 99n,
      latestProcessedSlot: 5n,
    });
    await expect(checkpoints.loadCheckpointAndTip({ slotFrom: 9n, slotTo: 1n })).rejects.toThrow(
      "slot-from (9) must be less than or equal to slot-to (1)",
    );

    const signatures = new SignatureDiscoveryService(
      {
        getProgramId: () => sampleIdl.address,
      } as never,
      {
        getSignaturesForAddress: vi
          .fn()
          .mockResolvedValueOnce([
            { signature: "sig-4", slot: 40n },
            { signature: "sig-3", slot: 30n },
          ])
          .mockResolvedValueOnce([
            { signature: "sig-2", slot: 20n },
            { signature: "sig-1", slot: 10n },
          ]),
      } as never,
    );
    await expect(
      signatures.getSignaturesToProcess({
        currentSlot: 35n,
        latestProcessedSlot: 15n,
      }),
    ).resolves.toEqual([
      { signature: "sig-2", slot: 20n },
      { signature: "sig-3", slot: 30n },
    ]);

    const metadata = await buildProgramMetadata();
    const decode = new InstructionDecodeService({
      getMetadata: () => metadata,
    } as never);
    expect(
      decode.decode(Buffer.from("f223c68952e1f2b6beef", "hex").toString("base64")),
    ).toEqual({
      data: { amount: "42" },
      name: "deposit",
    });
    expect(decode.decode(Buffer.from("deadbeefdeadbeef", "hex").toString("base64"))).toBeNull();

    const fetch = new TransactionFetchService(
      {
        getProgramId: () => sampleIdl.address,
      } as never,
      {
        getTransaction: vi.fn().mockResolvedValue({
          blockTime: null,
          meta: {
            err: null,
            innerInstructions: [
              {
                index: 0,
                instructions: [
                  {
                    accounts: [2],
                    data: "inner",
                    programIdIndex: 1,
                    stackHeight: null,
                  },
                ],
              },
            ],
            loadedAddresses: {
              readonly: ["other-program"],
              writable: ["loaded-writable"],
            },
            logMessages: [],
          },
          slot: 88n,
          transaction: {
            message: {
              accountKeys: ["signer-1", sampleIdl.address, "vault-1"],
              header: {
                numReadonlySignedAccounts: 0,
                numReadonlyUnsignedAccounts: 1,
                numRequiredSignatures: 1,
              },
              instructions: [
                {
                  accounts: [2],
                  data: "outer",
                  programIdIndex: 1,
                  stackHeight: null,
                },
                {
                  accounts: [2],
                  data: "foreign",
                  programIdIndex: 4,
                  stackHeight: null,
                },
              ],
            },
            signatures: ["sig-1"],
          },
        }),
      } as never,
    );

    await expect(fetch.fetch("sig-1")).resolves.toMatchObject({
      processedSlot: 88n,
      signature: "sig-1",
      signer: "signer-1",
      transactionInstructions: [
        expect.objectContaining({ data: "outer" }),
        expect.objectContaining({ data: "inner" }),
      ],
      writableLoadedAddresses: ["loaded-writable"],
    });
  });
});
