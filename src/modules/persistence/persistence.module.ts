import { Module } from "@nestjs/common";

import { createKyselyClient } from "../../infrastructure/db/kysely/client.js";
import { IndexerCheckpointRepository } from "../../infrastructure/repositories/indexer-checkpoint.repository.js";
import { ProgramDefinitionRepository } from "../../infrastructure/repositories/program-definition.repository.js";
import { AppConfigService } from "../config/config.service.js";
import { KYSELY_DB } from "./persistence.constants.js";
import { PersistenceService } from "./services/persistence.service.js";

@Module({
  providers: [
    {
      provide: KYSELY_DB,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => {
        return createKyselyClient(config.getDatabaseUrl());
      },
    },
    ProgramDefinitionRepository,
    IndexerCheckpointRepository,
    PersistenceService,
  ],
  exports: [KYSELY_DB, ProgramDefinitionRepository, IndexerCheckpointRepository, PersistenceService],
})
export class PersistenceModule {}
