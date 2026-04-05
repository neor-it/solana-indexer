import { Inject, Injectable } from "@nestjs/common";
import type { Idl } from "@coral-xyz/anchor";
import type { IdlField, IdlType } from "@coral-xyz/anchor/dist/cjs/idl.js";
import type { Kysely } from "kysely";
import { sql } from "kysely";

import type { DatabaseSchema } from "../../../infrastructure/db/kysely/types.js";
import { KYSELY_DB } from "../../persistence/persistence.constants.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";
import { toSnakeCase } from "../../../shared/strings.js";
import type { TypeMap } from "../schema.types.js";
import { mapIdlTypeToColumn } from "../schema.types.js";

const INTERNAL_ROW_ID_COLUMN = "indexer_row_id";

@Injectable()
export class SchemaService {
  public constructor(
    @Inject(KYSELY_DB)
    private readonly db: Kysely<DatabaseSchema>,
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
  ) {}

  public generateDynamicSchemaSql(idl: Idl = this.programs.getIdl(), typesMap?: TypeMap): string {
    const resolvedTypesMap = typesMap ?? this.programs.getMetadata().typesMap;

    return [
      ...this.buildAccountTables(idl.accounts ?? [], resolvedTypesMap),
      ...this.buildInstructionTables(idl.instructions, resolvedTypesMap),
    ].join("\n");
  }

  public async ensureReadModelTables(): Promise<void> {
    const metadata = this.programs.getMetadata();
    const statements = [
      ...this.buildAccountTables(metadata.idl.accounts ?? [], metadata.typesMap),
      ...this.buildInstructionTables(metadata.idl.instructions, metadata.typesMap),
    ];

    for (const statement of statements) {
      await sql.raw(statement).execute(this.db);
    }
  }

  public buildAccountTables(accounts: NonNullable<Idl["accounts"]>, typesMap: TypeMap): string[] {
    const sqlStatements: string[] = [];

    for (const account of accounts) {
      const accountType = typesMap.get(account.name);

      if (!accountType || accountType.type.kind !== "struct") {
        continue;
      }

      const tableName = `accounts_${toSnakeCase(account.name)}`;
      const columns = [
        `${INTERNAL_ROW_ID_COLUMN} SERIAL PRIMARY KEY`,
        "pubkey VARCHAR(44) NOT NULL",
        "slot BIGINT NOT NULL",
        "updated_at TIMESTAMPTZ DEFAULT NOW()",
      ];

      for (const field of accountType.type.fields ?? []) {
        if (typeof field !== "object" || field === null || !("name" in field)) {
          continue;
        }

        const idlField = field as IdlField;
        const { nullable, sqlType } = mapIdlTypeToColumn(idlField.type as IdlType, typesMap);
        columns.push(`${toSnakeCase(idlField.name)} ${sqlType}${nullable ? "" : " NOT NULL"}`);
      }

      sqlStatements.push(`
        CREATE TABLE IF NOT EXISTS ${tableName} (
          ${columns.join(",\n          ")}
        );

        CREATE INDEX IF NOT EXISTS ${tableName}_pubkey_idx
          ON ${tableName} (pubkey);

        CREATE INDEX IF NOT EXISTS ${tableName}_slot_idx
          ON ${tableName} (slot);

      `);
    }

    return sqlStatements;
  }

  public buildInstructionTables(instructions: Idl["instructions"], typesMap: TypeMap): string[] {
    const sqlStatements: string[] = [];

    for (const instruction of instructions) {
      const tableName = `instructions_${toSnakeCase(instruction.name)}`;
      const columns = [
        `${INTERNAL_ROW_ID_COLUMN} SERIAL PRIMARY KEY`,
        "slot BIGINT NOT NULL",
        "tx_signature VARCHAR(88) NOT NULL",
        "signer VARCHAR(44) NOT NULL",
        "created_at TIMESTAMPTZ DEFAULT NOW()",
      ];

      for (const arg of instruction.args) {
        const { nullable, sqlType } = mapIdlTypeToColumn(arg.type as IdlType, typesMap);
        columns.push(`${toSnakeCase(arg.name)} ${sqlType}${nullable ? "" : " NOT NULL"}`);
      }

      sqlStatements.push(`
        CREATE TABLE IF NOT EXISTS ${tableName} (
          ${columns.join(",\n          ")}
        );

        CREATE INDEX IF NOT EXISTS ${tableName}_slot_idx
          ON ${tableName} (slot);

        CREATE INDEX IF NOT EXISTS ${tableName}_signer_idx
          ON ${tableName} (signer);

        CREATE INDEX IF NOT EXISTS ${tableName}_tx_signature_idx
          ON ${tableName} (tx_signature);
      `);
    }

    return sqlStatements;
  }
}
