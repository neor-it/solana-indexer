import { Global, Module } from "@nestjs/common";

import { PROGRAM_METADATA } from "./program.constants.js";
import { IdlRegistryService } from "./services/idl-registry.service.js";
import { ProgramMetadataFactory } from "./services/program-metadata-factory.service.js";
import { ProgramRegistryService } from "./services/program-registry.service.js";
import { ProgramService } from "./services/program.service.js";

@Global()
@Module({
  providers: [
    IdlRegistryService,
    ProgramMetadataFactory,
    ProgramRegistryService,
    ProgramService,
    {
      provide: PROGRAM_METADATA,
      inject: [ProgramRegistryService],
      useFactory: (programs: ProgramRegistryService) => programs.getMetadata(),
    },
  ],
  exports: [
    IdlRegistryService,
    ProgramMetadataFactory,
    ProgramRegistryService,
    ProgramService,
    PROGRAM_METADATA,
  ],
})
export class ProgramModule {}
