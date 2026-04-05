import { describe, expect, it } from "vitest";

import { sampleIdl } from "../helpers/sample-idl.js";

describe("program and schema helpers", () => {
  it("builds discriminator maps and metadata from the current IDL helpers", async () => {
    const {
      buildAccountDiscriminatorMap,
      buildDiscriminatorMap,
      buildTypesMap,
    } = await import("@/modules/program/program.utils.js");
    const { ProgramMetadataFactory } = await import(
      "@/modules/program/services/program-metadata-factory.service.js"
    );

    const typesMap = buildTypesMap(sampleIdl.types as never);
    const instructionMap = buildDiscriminatorMap(sampleIdl as never);
    const accountMap = buildAccountDiscriminatorMap(sampleIdl as never);

    expect(typesMap.get("Metadata")?.name).toBe("Metadata");
    expect(instructionMap.get("f223c68952e1f2b6")).toBe("deposit");
    expect(accountMap.size).toBe(3);

    const factory = new ProgramMetadataFactory({
      getIdl: () => sampleIdl as never,
    } as never);
    const metadata = factory.create();

    expect(metadata.programId).toBe(sampleIdl.address);
    expect(metadata.discriminatorMap.get("f223c68952e1f2b6")).toBe("deposit");
    expect(metadata.accountDiscriminatorMap.size).toBe(3);
  });

  it("maps IDL types and generates the current dynamic schema", async () => {
    const { mapIdlTypeToColumn } = await import("@/modules/schema/schema.types.js");
    const { buildTypesMap } = await import("@/modules/program/program.utils.js");
    const { SchemaService } = await import("@/modules/schema/services/schema.service.js");
    const typesMap = buildTypesMap(sampleIdl.types as never);

    expect(mapIdlTypeToColumn("bool", typesMap)).toEqual({
      nullable: false,
      sqlType: "BOOLEAN",
    });
    expect(mapIdlTypeToColumn("u128", typesMap)).toEqual({
      nullable: false,
      sqlType: "NUMERIC(39,0)",
    });
    expect(mapIdlTypeToColumn({ option: "u64" }, typesMap)).toEqual({
      nullable: true,
      sqlType: "BIGINT",
    });
    expect(mapIdlTypeToColumn({ defined: { name: "EmptyEnum" } }, typesMap)).toEqual({
      nullable: false,
      sqlType: "TEXT",
    });
    expect(mapIdlTypeToColumn({ defined: { name: "RichEnum" } }, typesMap)).toEqual({
      nullable: false,
      sqlType: "JSONB",
    });

    const service = new SchemaService(
      {} as never,
      {
        getIdl: () => sampleIdl as never,
        getMetadata: () => ({ idl: sampleIdl, typesMap }),
      } as never,
    );

    const sql = service.generateDynamicSchemaSql(sampleIdl as never, typesMap);

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS accounts_vault_account");
    expect(sql).toContain("authority VARCHAR(44) NOT NULL");
    expect(sql).toContain("nickname TEXT");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS instructions_deposit");
    expect(sql).toContain("tx_signature VARCHAR(88) NOT NULL");
    expect(sql).toContain("metadata JSONB NOT NULL");
  });
});
