import type { IdlType, IdlTypeDef } from "@coral-xyz/anchor/dist/cjs/idl.js";

export type ColumnDefinition = {
  nullable: boolean;
  sqlType: string;
};

export type TypeMap = Map<string, IdlTypeDef>;

export const mapIdlTypeToColumn = (
  type: IdlType,
  typesMap: TypeMap,
  nullable = false,
): ColumnDefinition => {
  if (type === "bool") return { sqlType: "BOOLEAN", nullable };
  if (type === "u8" || type === "i8") return { sqlType: "SMALLINT", nullable };
  if (type === "u16" || type === "i16") return { sqlType: "SMALLINT", nullable };
  if (type === "u32" || type === "i32") return { sqlType: "INTEGER", nullable };
  if (type === "u64" || type === "i64") return { sqlType: "BIGINT", nullable };
  if (type === "u128" || type === "i128") return { sqlType: "NUMERIC(39,0)", nullable };
  if (type === "f32") return { sqlType: "REAL", nullable };
  if (type === "f64") return { sqlType: "DOUBLE PRECISION", nullable };
  if (type === "string") return { sqlType: "TEXT", nullable };
  if (type === "pubkey") return { sqlType: "VARCHAR(44)", nullable };
  if (type === "bytes") return { sqlType: "BYTEA", nullable };

  if (typeof type === "object") {
    if ("option" in type) {
      return mapIdlTypeToColumn(type.option, typesMap, true);
    }

    if ("vec" in type || "array" in type) {
      return { sqlType: "JSONB", nullable };
    }

    if ("defined" in type) {
      const typeName = typeof type.defined === "string" ? type.defined : type.defined.name;
      const resolved = typesMap.get(typeName);

      if (!resolved) {
        return { sqlType: "JSONB", nullable };
      }

      if (resolved.type.kind === "enum") {
        const hasData = resolved.type.variants.some((variant) => (variant.fields?.length ?? 0) > 0);
        return { sqlType: hasData ? "JSONB" : "TEXT", nullable };
      }

      if (resolved.type.kind === "struct") {
        return { sqlType: "JSONB", nullable };
      }
    }
  }

  return { sqlType: "JSONB", nullable };
};
