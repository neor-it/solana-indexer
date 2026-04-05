import { Inject, Injectable } from "@nestjs/common";
import type { OnApplicationShutdown } from "@nestjs/common";
import type { Kysely } from "kysely";

import { IndexerCheckpointRepository } from "../../../infrastructure/repositories/indexer-checkpoint.repository.js";
import { ProgramDefinitionRepository } from "../../../infrastructure/repositories/program-definition.repository.js";
import { AppConfigService } from "../../config/config.service.js";
import { KYSELY_DB } from "../persistence.constants.js";
import type { DatabaseSchema } from "../../../infrastructure/db/kysely/types.js";
import { migrateToLatest } from "../../../infrastructure/db/kysely/migrator.js";

@Injectable()
export class PersistenceService implements OnApplicationShutdown {
  public constructor(
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(KYSELY_DB) private readonly db: Kysely<DatabaseSchema>,
    @Inject(ProgramDefinitionRepository)
    private readonly programDefinitions: ProgramDefinitionRepository,
    @Inject(IndexerCheckpointRepository)
    private readonly checkpoints: IndexerCheckpointRepository,
  ) {}

  public getDatabaseUrl(): string | undefined {
    return this.config.getDatabaseUrl();
  }

  public getProgramDefinitionRepository(): ProgramDefinitionRepository {
    return this.programDefinitions;
  }

  public getCheckpointRepository(): IndexerCheckpointRepository {
    return this.checkpoints;
  }

  public async migrateToLatest(): Promise<void> {
    const { error } = await migrateToLatest(this.db);

    if (error) {
      throw error;
    }
  }

  public async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
  }
}
