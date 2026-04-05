import { Inject, Injectable } from "@nestjs/common";
import type { Kysely } from "kysely";
import { sql } from "kysely";

import type { DatabaseExecutor, DatabaseSchema } from "../db/kysely/types.js";
import { KYSELY_DB } from "../../modules/persistence/persistence.constants.js";

@Injectable()
export class IndexerCheckpointRepository {
  public constructor(
    @Inject(KYSELY_DB)
    private readonly db: Kysely<DatabaseSchema>,
  ) {}

  public async getLastProcessedSlot(programId: string): Promise<bigint | null> {
    const row = await this.db
      .selectFrom("indexer_checkpoints")
      .select("last_processed_slot")
      .where("program_id", "=", programId)
      .executeTakeFirst();

    return row ? BigInt(row.last_processed_slot) : null;
  }

  public async upsertLastProcessedSlot(
    programId: string,
    slot: bigint,
    executor: DatabaseExecutor = this.db,
  ): Promise<void> {
    const serializedSlot = slot.toString();

    await executor
      .insertInto("indexer_checkpoints")
      .values({
        last_processed_slot: serializedSlot,
        program_id: programId,
      })
      .onConflict((conflict) =>
        conflict.column("program_id").doUpdateSet({
          last_processed_slot: sql<string>`greatest(indexer_checkpoints.last_processed_slot, excluded.last_processed_slot)`,
          updated_at: sql<Date>`now()`,
        }),
      )
      .execute();
  }
}
