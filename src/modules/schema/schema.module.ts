import { Global, Module } from "@nestjs/common";

import { PersistenceModule } from "../persistence/persistence.module.js";
import { ProgramModule } from "../program/program.module.js";
import { DirectWriteService } from "./services/direct-write.service.js";
import { SchemaService } from "./services/schema.service.js";

@Global()
@Module({
  imports: [PersistenceModule, ProgramModule],
  providers: [DirectWriteService, SchemaService],
  exports: [DirectWriteService, SchemaService],
})
export class SchemaModule {}
