import { Injectable } from "@nestjs/common";
import * as dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

export const APP_MODES = ["api", "indexer"] as const;
export const INDEXER_MODES = ["realtime", "backfill"] as const;

const emptyToUndefined = (value: string | undefined) =>
  value === undefined || value.trim() === "" ? undefined : value;

const envSchema = z.object({
  APP_MODE: z.enum(APP_MODES).default("api"),
  APP_PORT: z
    .preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65_535))
    .default(3000),
  BACKFILL_SIGNATURES: z.string().optional(),
  BACKFILL_SLOT_FROM: z.string().optional(),
  BACKFILL_SLOT_TO: z.string().optional(),
  DATABASE_URL: z.url(),
  INDEXER_MODE: z.enum(INDEXER_MODES).optional(),
  LOG_LEVEL: z.string().optional(),
  PROGRAM_IDL_PATH: z.string(),
  SOLANA_RPC_URL: z.url(),
  SOLANA_WEBSOCKET_URL: z.url(),
});

export type AppMode = typeof APP_MODES[number];
export type IndexerMode = typeof INDEXER_MODES[number];

export type AppEnv = z.infer<typeof envSchema>;

export type IndexerRealtimeConfig = {
  kind: "realtime";
};

export type IndexerBackfillSignaturesConfig = {
  kind: "backfill-signatures";
  signatures: string[];
};

export type IndexerBackfillSlotRangeConfig = {
  kind: "backfill-slot-range";
  slotFrom: bigint;
  slotTo: bigint;
};

export type IndexerRuntimeConfig =
  | IndexerRealtimeConfig
  | IndexerBackfillSignaturesConfig
  | IndexerBackfillSlotRangeConfig;

@Injectable()
export class AppConfigService {
  private readonly env: AppEnv;

  public constructor() {
    this.env = this.parseEnv(process.env);
  }

  public getAppMode(): AppMode {
    return this.env.APP_MODE;
  }

  public getHttpPort(): number {
    return this.env.APP_PORT;
  }

  public getLogLevel(): string {
    return this.env.LOG_LEVEL ?? "info";
  }

  public getDatabaseUrl(): string {
    return this.env.DATABASE_URL;
  }

  public getProgramIdlPath(): string {
    return this.env.PROGRAM_IDL_PATH;
  }

  public getRpcUrl(): string {
    return this.env.SOLANA_RPC_URL;
  }

  public getWsUrl(): string {
    return this.env.SOLANA_WEBSOCKET_URL;
  }

  public getIndexerMode(): IndexerMode {
    return this.env.INDEXER_MODE ?? "realtime";
  }

  public getIndexerRuntimeConfig(): IndexerRuntimeConfig {
    const mode = this.getIndexerMode();

    if (mode === "realtime") {
      this.assertNoBackfillInputs();
      return { kind: "realtime" };
    }

    const signatures = this.parseSignatureList(this.env.BACKFILL_SIGNATURES);
    const slotFrom = this.parseUnsignedBigInt(
      this.env.BACKFILL_SLOT_FROM,
      "BACKFILL_SLOT_FROM",
    );

    const slotTo = this.parseUnsignedBigInt(
      this.env.BACKFILL_SLOT_TO,
      "BACKFILL_SLOT_TO",
    );

    if (signatures && (slotFrom !== undefined || slotTo !== undefined)) {
      throw new Error(
        "BACKFILL_SIGNATURES cannot be combined with BACKFILL_SLOT_FROM or BACKFILL_SLOT_TO",
      );
    }

    if (signatures) {
      return {
        kind: "backfill-signatures",
        signatures,
      };
    }

    if (slotFrom === undefined || slotTo === undefined) {
      throw new Error(
        "INDEXER_MODE=backfill requires BACKFILL_SIGNATURES or both BACKFILL_SLOT_FROM and BACKFILL_SLOT_TO",
      );
    }

    if (slotFrom > slotTo) {
      throw new Error(
        "BACKFILL_SLOT_FROM must be less than or equal to BACKFILL_SLOT_TO",
      );
    }

    return {
      kind: "backfill-slot-range",
      slotFrom,
      slotTo,
    };
  }

  private parseEnv(source: NodeJS.ProcessEnv): AppEnv {
    const parsed = envSchema.safeParse(source);

    if (parsed.success) {
      return parsed.data;
    }

    throw new Error(
      `Invalid new app environment:\n${parsed.error.issues
        .map((issue) => `- ${issue.path.join(".") || "env"}: ${issue.message}`)
        .join("\n")}`,
    );
  }

  private assertNoBackfillInputs(): void {
    if (
      this.env.BACKFILL_SIGNATURES !== undefined ||
      this.env.BACKFILL_SLOT_FROM !== undefined ||
      this.env.BACKFILL_SLOT_TO !== undefined
    ) {
      throw new Error(
        "BACKFILL_SIGNATURES, BACKFILL_SLOT_FROM, and BACKFILL_SLOT_TO are only valid when INDEXER_MODE=backfill",
      );
    }
  }

  private parseUnsignedBigInt(
    value: string | undefined,
    fieldName: string,
  ): bigint | undefined {
    if (value === undefined) {
      return undefined;
    }

    if (!/^\d+$/.test(value)) {
      throw new Error(`${fieldName} must be an unsigned integer`);
    }

    return BigInt(value);
  }

  private parseSignatureList(value: string | undefined): string[] | undefined {
    if (value === undefined) {
      return undefined;
    }

    const signatures = value
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);

    if (signatures.length === 0) {
      throw new Error(
        "BACKFILL_SIGNATURES must contain at least one signature",
      );
    }

    return [...new Set(signatures)];
  }
}
