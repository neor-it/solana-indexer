import { Inject, Injectable } from "@nestjs/common";
import type { Kysely } from "kysely";

import type { DatabaseSchema, ProgramDefinition } from "../db/kysely/types.js";
import { KYSELY_DB } from "../../modules/persistence/persistence.constants.js";

@Injectable()
export class ProgramDefinitionRepository {
  public constructor(
    @Inject(KYSELY_DB)
    private readonly db: Kysely<DatabaseSchema>,
  ) {}

  public async findByProgramId(programId: string): Promise<ProgramDefinition | undefined> {
    return this.db
      .selectFrom("program_definitions")
      .selectAll()
      .where("program_id", "=", programId)
      .executeTakeFirst();
  }

  public async upsert(programId: string, idl: ProgramDefinition["idl"]): Promise<void> {
    await this.db
      .insertInto("program_definitions")
      .values({
        idl,
        program_id: programId,
      })
      .onConflict((conflict) =>
        conflict.column("program_id").doUpdateSet(({ ref }) => ({
          idl,
          updated_at: ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
}
