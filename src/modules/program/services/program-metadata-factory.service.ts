import { Inject, Injectable } from "@nestjs/common";
import { BorshCoder } from "@coral-xyz/anchor";

import type { ProgramMetadata } from "../program.types.js";
import { buildAccountDiscriminatorMap, buildDiscriminatorMap, buildTypesMap } from "../program.utils.js";
import { toProgramAddress } from "../../../shared/solana.js";
import { IdlRegistryService } from "./idl-registry.service.js";

@Injectable()
export class ProgramMetadataFactory {
  public constructor(
    @Inject(IdlRegistryService)
    private readonly idlRegistry: IdlRegistryService,
  ) {}

  public create(): ProgramMetadata {
    const idl = this.idlRegistry.getIdl();
    const programId = idl.address;

    if (!programId) {
      throw new Error("IDL address is required");
    }

    return {
      accountDiscriminatorMap: buildAccountDiscriminatorMap(idl),
      coder: new BorshCoder(idl),
      discriminatorMap: buildDiscriminatorMap(idl),
      idl,
      programAddress: toProgramAddress(programId),
      programId,
      typesMap: buildTypesMap(idl.types ?? []),
    };
  }
}
