import { Module } from "@nestjs/common";

import { ApiModule } from "./modules/api/api.module.js";
import { ConfigModule } from "./modules/config/config.module.js";
import { IndexerModule } from "./modules/indexer/indexer.module.js";
import { LoggingModule } from "./modules/logging/logging.module.js";
import { PersistenceModule } from "./modules/persistence/persistence.module.js";
import { ProgramModule } from "./modules/program/program.module.js";
import { QueryModule } from "./modules/query/query.module.js";
import { SchemaModule } from "./modules/schema/schema.module.js";
import { SolanaModule } from "./modules/solana/solana.module.js";

@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    ApiModule,
    IndexerModule,
    ProgramModule,
    QueryModule,
    PersistenceModule,
    SchemaModule,
    SolanaModule,
  ],
})
export class AppModule {}
