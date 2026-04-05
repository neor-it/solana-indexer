import type { BorshCoder, Idl } from "@coral-xyz/anchor";
import type { IdlTypeDef } from "@coral-xyz/anchor/dist/cjs/idl.js";
import type { ProgramAddress } from "../../shared/solana.js";

export type TypeMap = Map<string, IdlTypeDef>;

export type ProgramMetadata = {
  accountDiscriminatorMap: Map<string, string>;
  coder: BorshCoder;
  discriminatorMap: Map<string, string>;
  idl: Idl;
  programAddress: ProgramAddress;
  programId: string;
  typesMap: TypeMap;
};
