import type {
  ColumnType,
  Insertable,
  Kysely,
  Selectable,
  Transaction,
  Updateable,
} from "kysely";

import type { Idl } from "@coral-xyz/anchor";

export interface ProgramDefinitionsTable {
  created_at: ColumnType<Date, Date | string | undefined, never>;
  idl: ColumnType<Idl, Idl | string, Idl | string>;
  program_id: string;
  updated_at: ColumnType<Date, Date | string | undefined, Date | string | undefined>;
}

export interface IndexerCheckpointsTable {
  created_at: ColumnType<Date, Date | string | undefined, never>;
  last_processed_slot: ColumnType<string, string | bigint, string | bigint>;
  program_id: string;
  updated_at: ColumnType<Date, Date | string | undefined, Date | string | undefined>;
}

export interface DatabaseSchema {
  indexer_checkpoints: IndexerCheckpointsTable;
  program_definitions: ProgramDefinitionsTable;
}

export type ProgramDefinition = Selectable<ProgramDefinitionsTable>;
export type NewProgramDefinition = Insertable<ProgramDefinitionsTable>;
export type ProgramDefinitionUpdate = Updateable<ProgramDefinitionsTable>;

export type IndexerCheckpoint = Selectable<IndexerCheckpointsTable>;
export type NewIndexerCheckpoint = Insertable<IndexerCheckpointsTable>;
export type IndexerCheckpointUpdate = Updateable<IndexerCheckpointsTable>;

export type DatabaseExecutor = Kysely<DatabaseSchema> | Transaction<DatabaseSchema>;
