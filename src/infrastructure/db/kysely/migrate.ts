import { createKyselyClient } from "./client.js";
import { migrateToLatest } from "./migrator.js";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to run Kysely migrations");
}

const db = createKyselyClient(databaseUrl);

try {
  const { error, results } = await migrateToLatest(db);

  for (const result of results ?? []) {
    console.log(`${result.migrationName}: ${result.status}`);
  }

  if (error) {
    throw error;
  }
} finally {
  await db.destroy();
}
