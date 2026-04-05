import { createHash } from "node:crypto";
import * as fs from "node:fs";

import type { Idl } from "@coral-xyz/anchor";
import type { IdlTypeDef } from "@coral-xyz/anchor/dist/cjs/idl.js";

export const parseIdlFile = (filePath: string): Idl => {
  let rawIdl: string;

  try {
    rawIdl = fs.readFileSync(filePath, "utf8");
  } catch (error) {
    throw new Error(`Failed to read IDL at ${filePath}: ${String(error)}`);
  }

  try {
    return JSON.parse(rawIdl) as Idl;
  } catch (error) {
    throw new Error(`Failed to parse IDL JSON at ${filePath}: ${String(error)}`);
  }
};

export const buildTypesMap = (types: IdlTypeDef[]): Map<string, IdlTypeDef> => {
  const map = new Map<string, IdlTypeDef>();

  for (const type of types) {
    map.set(type.name, type);
  }

  return map;
};

export const buildDiscriminatorMap = (idl: Idl): Map<string, string> => {
  const map = new Map<string, string>();

  for (const instruction of idl.instructions) {
    const hash = createHash("sha256").update(`global:${instruction.name}`).digest();
    map.set(hash.slice(0, 8).toString("hex"), instruction.name);
  }

  return map;
};

export const buildAccountDiscriminatorMap = (idl: Idl): Map<string, string> => {
  const map = new Map<string, string>();

  for (const account of idl.accounts ?? []) {
    const hash = createHash("sha256").update(`account:${account.name}`).digest();
    map.set(hash.slice(0, 8).toString("hex"), account.name);
  }

  return map;
};
