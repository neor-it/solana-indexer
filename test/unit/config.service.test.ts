import { describe, expect, it, vi } from "vitest";

import { sampleIdl } from "../helpers/sample-idl.js";
import { applyBaseEnv } from "../helpers/test-env.js";

const writeSampleIdl = () => {
  vi.stubEnv("PROGRAM_IDL_PATH", "/tmp/indexer-test-idl.json");
  return import("node:fs").then((fs) =>
    fs.writeFileSync("/tmp/indexer-test-idl.json", JSON.stringify(sampleIdl)),
  );
};

describe("AppConfigService", () => {
  it("parses api mode and default realtime indexer mode", async () => {
    applyBaseEnv({
      APP_MODE: "api",
    });
    await writeSampleIdl();
    const { AppConfigService } = await import("@/modules/config/config.service.js");

    const service = new AppConfigService();

    expect(service.getAppMode()).toBe("api");
    expect(service.getHttpPort()).toBe(3000);
    expect(service.getDatabaseUrl()).toContain("indexer_test");
    expect(service.getIndexerMode()).toBe("realtime");
    expect(service.getIndexerRuntimeConfig()).toEqual({ kind: "realtime" });
  });

  it("parses both backfill modes", async () => {
    await writeSampleIdl();
    const { AppConfigService } = await import("@/modules/config/config.service.js");

    applyBaseEnv({
      APP_MODE: "indexer",
      BACKFILL_SIGNATURES: "sig-1,sig-2,sig-1",
      INDEXER_MODE: "backfill",
    });
    expect(new AppConfigService().getIndexerRuntimeConfig()).toEqual({
      kind: "backfill-signatures",
      signatures: ["sig-1", "sig-2"],
    });

    applyBaseEnv({
      APP_MODE: "indexer",
      BACKFILL_SLOT_FROM: "10",
      BACKFILL_SLOT_TO: "20",
      INDEXER_MODE: "backfill",
    });
    expect(new AppConfigService().getIndexerRuntimeConfig()).toEqual({
      kind: "backfill-slot-range",
      slotFrom: 10n,
      slotTo: 20n,
    });
  });

  it("rejects invalid backfill combinations", async () => {
    await writeSampleIdl();
    const { AppConfigService } = await import("@/modules/config/config.service.js");

    applyBaseEnv({
      APP_MODE: "indexer",
      BACKFILL_SLOT_FROM: "1",
    });
    expect(() => new AppConfigService().getIndexerRuntimeConfig()).toThrow(
      "BACKFILL_SIGNATURES, BACKFILL_SLOT_FROM, and BACKFILL_SLOT_TO are only valid when INDEXER_MODE=backfill",
    );

    applyBaseEnv({
      APP_MODE: "indexer",
      INDEXER_MODE: "backfill",
    });
    expect(() => new AppConfigService().getIndexerRuntimeConfig()).toThrow(
      "INDEXER_MODE=backfill requires BACKFILL_SIGNATURES or both BACKFILL_SLOT_FROM and BACKFILL_SLOT_TO",
    );

    applyBaseEnv({
      APP_MODE: "indexer",
      BACKFILL_SIGNATURES: "sig-1",
      BACKFILL_SLOT_FROM: "1",
      INDEXER_MODE: "backfill",
    });
    expect(() => new AppConfigService().getIndexerRuntimeConfig()).toThrow(
      "BACKFILL_SIGNATURES cannot be combined with BACKFILL_SLOT_FROM or BACKFILL_SLOT_TO",
    );
  });
});
