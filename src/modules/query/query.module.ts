import { Module } from "@nestjs/common";

import { PersistenceModule } from "../persistence/persistence.module.js";
import { ProgramModule } from "../program/program.module.js";
import { QueryService } from "./services/query.service.js";

@Module({
  imports: [PersistenceModule, ProgramModule],
  providers: [QueryService],
  exports: [QueryService],
})
export class QueryModule {}
