import type { Kysely } from "kysely";
import { sql } from "kysely";

import type { DatabaseSchema } from "../types.js";

export const up = async (db: Kysely<DatabaseSchema>): Promise<void> => {
  await db.schema
    .createTable("program_definitions")
    .ifNotExists()
    .addColumn("program_id", "varchar(44)", (column) => column.primaryKey())
    .addColumn("idl", "jsonb", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn("updated_at", "timestamptz", (column) => column.notNull().defaultTo(sql`now()`))
    .execute();

  await db.schema
    .createTable("indexer_checkpoints")
    .ifNotExists()
    .addColumn("program_id", "varchar(44)", (column) => column.primaryKey())
    .addColumn("last_processed_slot", "bigint", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn("updated_at", "timestamptz", (column) => column.notNull().defaultTo(sql`now()`))
    .execute();
};

export const down = async (db: Kysely<DatabaseSchema>): Promise<void> => {
  await db.schema.dropTable("indexer_checkpoints").ifExists().execute();
  await db.schema.dropTable("program_definitions").ifExists().execute();
};
