import { FileMigrationProvider, Migrator, type Kysely, type MigrationResultSet } from "kysely";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { DatabaseSchema } from "./types.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

export const createKyselyMigrator = (db: Kysely<DatabaseSchema>): Migrator =>
  new Migrator({
    db,
    provider: new FileMigrationProvider({
      fs,
      migrationFolder: path.join(currentDirectory, "migrations"),
      path,
    }),
  });

export const migrateToLatest = async (
  db: Kysely<DatabaseSchema>,
): Promise<MigrationResultSet> => createKyselyMigrator(db).migrateToLatest();
