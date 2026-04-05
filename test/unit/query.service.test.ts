import { beforeEach, describe, expect, it, vi } from "vitest";

import { sampleIdl } from "../helpers/sample-idl.js";

describe("QueryService", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("validates list and aggregate query inputs against current instruction metadata", async () => {
    const { QueryService } = await import("@/modules/query/services/query.service.js");
    const { buildTypesMap } = await import("@/modules/program/program.utils.js");
    const typesMap = buildTypesMap(sampleIdl.types as never);
    const db = {};
    const service = new QueryService(
      db as never,
      {
        getMetadata: () => ({
          idl: sampleIdl,
          programId: sampleIdl.address,
          typesMap,
        }),
      } as never,
    );

    await expect(service.listInstructionRows("missing", {})).rejects.toThrow(
      "Unknown instruction 'missing'",
    );
    await expect(service.listInstructionRows("deposit", { limit: "0" })).rejects.toThrow(
      "limit must be an integer between 1 and 200",
    );
    await expect(service.listInstructionRows("deposit", { order: "sideways" })).rejects.toThrow(
      "order must be 'asc' or 'desc'",
    );
    await expect(service.listInstructionRows("deposit", { from_slot: "abc" })).rejects.toThrow(
      "from_slot must be a valid integer",
    );
    await expect(service.listInstructionRows("deposit", { "arg.memo.gte": "x" })).rejects.toThrow(
      "Only equality filters are supported for argument 'memo'",
    );
    await expect(service.listInstructionRows("deposit", { "arg.metadata": "{}" })).rejects.toThrow(
      "Filtering is not supported for argument 'metadata'",
    );
    await expect(service.listInstructionRows("deposit", { "arg.flag": "wat" })).rejects.toThrow(
      "Argument 'flag' expects a boolean value",
    );
    await expect(service.listInstructionRows("deposit", { "arg.amount": "abc" })).rejects.toThrow(
      "Argument 'amount' expects a numeric value",
    );
    await expect(
      service.aggregateInstructionRows("deposit", { field: "memo", metric: "sum" }),
    ).rejects.toThrow("Metric 'sum' requires a numeric argument");
    await expect(
      service.aggregateInstructionRows("deposit", { field: "amount", group_by: "slot", metric: "sum" }),
    ).rejects.toThrow("group_by must be 'signer'");
  });

  it("normalizes bigint-shaped row values", async () => {
    const { QueryService } = await import("@/modules/query/services/query.service.js");
    const { buildTypesMap } = await import("@/modules/program/program.utils.js");
    const typesMap = buildTypesMap(sampleIdl.types as never);
    const service = new QueryService(
      {} as never,
      {
        getMetadata: () => ({
          idl: sampleIdl,
          programId: sampleIdl.address,
          typesMap,
        }),
      } as never,
    );

    expect((service as any).normalizeRows([{ amount: 11n, latest_slot: 90n, ok: true }])).toEqual([
      { amount: "11", latest_slot: "90", ok: true },
    ]);
  });
});
