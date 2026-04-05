import type { Kysely } from "kysely";

import type { DatabaseSchema } from "../types.js";

export const up = async (db: Kysely<DatabaseSchema>): Promise<void> => {
  await db.schema.dropTable("raw_account_snapshots").ifExists().execute();
  await db.schema.dropTable("raw_instructions").ifExists().execute();
  await db.schema.dropTable("raw_transactions").ifExists().execute();
  await db.schema.dropTable("projection_runs").ifExists().execute();
};

export const down = async (): Promise<void> => {
  throw new Error("Down migration is not supported for dropped canonical tables");
};
