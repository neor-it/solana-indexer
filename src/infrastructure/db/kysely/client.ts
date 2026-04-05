import { Kysely } from "kysely";

import { createKyselyDialect } from "./dialect.js";
import type { DatabaseSchema } from "./types.js";

export const createKyselyClient = (databaseUrl: string): Kysely<DatabaseSchema> =>
  new Kysely<DatabaseSchema>({
    dialect: createKyselyDialect(databaseUrl),
  });
