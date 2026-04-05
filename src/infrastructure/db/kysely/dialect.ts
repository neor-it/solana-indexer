import { PostgresDialect } from "kysely";
import pg from "pg";

export const createKyselyDialect = (databaseUrl: string): PostgresDialect =>
  new PostgresDialect({
    pool: new pg.Pool({
      connectionString: databaseUrl,
      max: 10,
    }),
  });
