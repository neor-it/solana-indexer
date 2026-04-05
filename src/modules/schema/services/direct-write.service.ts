import { Inject, Injectable } from "@nestjs/common";
import type { IdlField, IdlType } from "@coral-xyz/anchor/dist/cjs/idl.js";
import type { Transaction } from "kysely";
import { sql } from "kysely";

import type { DatabaseSchema } from "../../../infrastructure/db/kysely/types.js";
import type {
  DecodedAccountSnapshot,
  DecodedInstruction,
} from "../../indexer/indexer.types.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";
import type { TypeMap } from "../schema.types.js";
import { mapIdlTypeToColumn } from "../schema.types.js";
import { toSnakeCase } from "../../../shared/strings.js";

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  !Buffer.isBuffer(value) &&
  !(value instanceof Uint8Array);

const isBnLike = (value: unknown): value is { toString(): string; toArrayLike?: unknown } =>
  typeof value === "object" &&
  value !== null &&
  "toString" in value &&
  typeof value.toString === "function" &&
  "toArrayLike" in value;

const isPublicKeyLike = (value: unknown): value is { toString(): string; toBase58?: unknown } =>
  typeof value === "object" &&
  value !== null &&
  "toString" in value &&
  typeof value.toString === "function" &&
  ("toBase58" in value || "toBytes" in value);

@Injectable()
export class DirectWriteService {
  public constructor(
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
  ) {}

  public async insertInstructionRow({
    executor,
    instruction,
    signer,
    slot,
    txSignature,
  }: {
    executor: Transaction<DatabaseSchema>;
    instruction: DecodedInstruction;
    signer: string;
    slot: bigint;
    txSignature: string;
  }): Promise<void> {
    const metadata = this.programs.getMetadata();
    const instructionDefinition = metadata.idl.instructions.find(
      (candidate) => candidate.name === instruction.name,
    );

    if (!instructionDefinition) {
      throw new Error(`Instruction ${instruction.name} is missing from IDL`);
    }

    const tableName = `instructions_${toSnakeCase(instruction.name)}`;
    const instructionData = instruction.data as Record<string, unknown>;
    const columns = [sql.ref("slot"), sql.ref("tx_signature"), sql.ref("signer")];
    const values = [sql`${slot.toString()}`, sql`${txSignature}`, sql`${signer}`];

    for (const arg of instructionDefinition.args) {
      columns.push(sql.ref(toSnakeCase(arg.name)));
      values.push(
        this.buildInstructionValueSql(
          instructionData[arg.name],
          arg.type as IdlType,
          metadata.typesMap,
        ),
      );
    }

    await sql`
      INSERT INTO ${sql.table(tableName)} (${sql.join(columns, sql`, `)})
      VALUES (${sql.join(values, sql`, `)})
    `.execute(executor);
  }

  public async insertAccountRow({
    account,
    executor,
    slot,
  }: {
    account: DecodedAccountSnapshot;
    executor: Transaction<DatabaseSchema>;
    slot: bigint;
  }): Promise<void> {
    const metadata = this.programs.getMetadata();
    const accountDefinition = metadata.idl.accounts?.find((entry) => entry.name === account.name);

    if (!accountDefinition) {
      throw new Error(`Account ${account.name} is missing from IDL`);
    }

    const accountType = metadata.typesMap.get(account.name);

    if (!accountType) {
      throw new Error(`Account type ${account.name} is missing from IDL types`);
    }

    if (accountType.type.kind !== "struct") {
      throw new Error(`Account ${account.name} is not a struct`);
    }

    const tableName = `accounts_${toSnakeCase(accountDefinition.name)}`;
    const accountData = account.data as Record<string, unknown>;
    const columns = [sql.ref("pubkey"), sql.ref("slot")];
    const values = [sql`${account.pubkey}`, sql`${slot.toString()}`];

    for (const field of accountType.type.fields ?? []) {
      if (typeof field !== "object" || field === null || !("name" in field)) {
        continue;
      }

      const idlField = field as IdlField;
      columns.push(sql.ref(toSnakeCase(idlField.name)));
      values.push(
        this.buildInstructionValueSql(
          accountData[idlField.name],
          idlField.type as IdlType,
          metadata.typesMap,
        ),
      );
    }

    await sql`
      INSERT INTO ${sql.table(tableName)} (${sql.join(columns, sql`, `)})
      VALUES (${sql.join(values, sql`, `)})
    `.execute(executor);
  }

  private buildInstructionValueSql(value: unknown, type: IdlType, typesMap: TypeMap) {
    if (value === undefined || value === null) {
      return sql`NULL`;
    }

    const { sqlType } = mapIdlTypeToColumn(type, typesMap);

    if (sqlType === "JSONB") {
      return sql`${JSON.stringify(this.serializeJsonValue(value))}::jsonb`;
    }

    if (sqlType === "BYTEA") {
      return sql`${this.normalizeByteaValue(value)}`;
    }

    if (sqlType === "BIGINT" || sqlType.startsWith("NUMERIC")) {
      return sql`${this.normalizeLargeNumericValue(value)}`;
    }

    return sql`${this.normalizeScalarValue(value)}`;
  }

  private normalizeScalarValue(value: unknown): unknown {
    if (value === null || value === undefined) {
      return null;
    }

    if (
      typeof value === "bigint" ||
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      return value;
    }

    if (Buffer.isBuffer(value)) {
      return value;
    }

    if (value instanceof Uint8Array) {
      return Buffer.from(value);
    }

    if (isPublicKeyLike(value) || isBnLike(value)) {
      return value.toString();
    }

    return JSON.stringify(this.serializeJsonValue(value));
  }

  private normalizeLargeNumericValue(value: unknown): string {
    if (typeof value === "bigint" || typeof value === "number" || typeof value === "string") {
      return value.toString();
    }

    if (isBnLike(value)) {
      return value.toString();
    }

    throw new Error(`Cannot normalize numeric value: ${String(value)}`);
  }

  private normalizeByteaValue(value: unknown): Buffer {
    if (Buffer.isBuffer(value)) {
      return value;
    }

    if (value instanceof Uint8Array) {
      return Buffer.from(value);
    }

    if (Array.isArray(value) && value.every((entry) => typeof entry === "number")) {
      return Buffer.from(value);
    }

    throw new Error(`Cannot normalize bytea value: ${String(value)}`);
  }

  private serializeJsonValue(value: unknown): unknown {
    if (value === null || value === undefined) {
      return null;
    }

    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      return value;
    }

    if (typeof value === "bigint" || isBnLike(value) || isPublicKeyLike(value)) {
      return value.toString();
    }

    if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
      return Array.from(value);
    }

    if (Array.isArray(value)) {
      return value.map((entry) => this.serializeJsonValue(entry));
    }

    if (isPlainObject(value)) {
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [key, this.serializeJsonValue(entry)]),
      );
    }

    return String(value);
  }
}
