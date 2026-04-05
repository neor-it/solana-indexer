import { Inject, Injectable } from "@nestjs/common";
import type { Idl } from "@coral-xyz/anchor";

import type { ProgramMetadata } from "../program.types.js";
import { ProgramMetadataFactory } from "./program-metadata-factory.service.js";

@Injectable()
export class ProgramRegistryService {
  private metadata: ProgramMetadata | undefined;

  public constructor(
    @Inject(ProgramMetadataFactory)
    private readonly metadataFactory: ProgramMetadataFactory,
  ) {}

  public getMetadata(): ProgramMetadata {
    if (!this.metadata) {
      this.metadata = this.metadataFactory.create();
    }

    return this.metadata;
  }

  public getIdl(): Idl {
    return this.getMetadata().idl;
  }

  public getProgramId(): string {
    return this.getMetadata().programId;
  }
}
