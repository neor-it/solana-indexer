import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Kysely } from "kysely";
import { sql } from "kysely";
import type { IdlInstruction, IdlType } from "@coral-xyz/anchor/dist/cjs/idl.js";

import { KYSELY_DB } from "../../persistence/persistence.constants.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";
import type { DatabaseSchema } from "../../../infrastructure/db/kysely/types.js";
import { toSnakeCase } from "../../../shared/strings.js";
import type { TypeMap } from "../../program/program.types.js";
import { mapIdlTypeToColumn } from "../../schema/schema.types.js";

type QueryOrder = "asc" | "desc";
type AggregateMetric = "count" | "sum" | "avg" | "min" | "max";
type FilterOperator = "eq" | "gte" | "lte";

type InstructionArgMetadata = {
  columnName: string;
  fieldName: string;
  filterKind: "numeric" | "scalar" | "unsupported";
  sqlType: string;
};

type InstructionMetadata = {
  args: Map<string, InstructionArgMetadata>;
  name: string;
  tableName: string;
};

type AccountFieldMetadata = {
  columnName: string;
  fieldName: string;
  filterKind: "numeric" | "scalar" | "unsupported";
  sqlType: string;
};

type AccountMetadata = {
  fields: Map<string, AccountFieldMetadata>;
  name: string;
  tableName: string;
};

type ParsedFilter = {
  column: string;
  operator: FilterOperator;
  value: string;
};

type ListInstructionQuery = {
  fromSlot?: bigint;
  limit: number;
  order: QueryOrder;
  signer?: string;
  toSlot?: bigint;
  txSignature?: string;
};

type AggregateInstructionQuery = Omit<ListInstructionQuery, "limit" | "order"> & {
  field?: string;
  groupBy?: "signer";
  metric: AggregateMetric;
};

type ListAccountQuery = {
  fromSlot?: bigint;
  limit: number;
  order: QueryOrder;
  pubkey?: string;
  toSlot?: bigint;
};

const LIST_LIMIT_DEFAULT = 50;
const LIST_LIMIT_MAX = 200;

@Injectable()
export class QueryService {
  public constructor(
    @Inject(KYSELY_DB)
    private readonly db: Kysely<DatabaseSchema>,
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
  ) {}

  public async listInstructionRows(instructionName: string, query: Record<string, string>) {
    const { metadata, programId } = this.requireInstructionMetadata(instructionName);
    const { filters, params } = this.parseListQuery(query);
    const clauses = this.buildWhereClauses(metadata, params, filters);
    const orderSql = sql.raw(params.order.toUpperCase());
    const result = await sql<Record<string, unknown>>`
      SELECT *
      FROM ${sql.table(metadata.tableName)}
      ${this.buildWhereSql(clauses)}
      ORDER BY ${sql.ref("slot")} ${orderSql}, ${sql.ref("indexer_row_id")} ${orderSql}
      LIMIT ${params.limit}
    `.execute(this.db);

    return {
      instruction: metadata.name,
      programId,
      rows: this.normalizeRows(result.rows),
    };
  }

  public async aggregateInstructionRows(instructionName: string, query: Record<string, string>) {
    const { metadata, programId } = this.requireInstructionMetadata(instructionName);
    const { filters, params } = this.parseAggregateQuery(query);
    const clauses = this.buildWhereClauses(metadata, params, filters);
    const metricColumn = this.getMetricColumn(params.metric, metadata, params.field);

    if (params.groupBy === "signer") {
      const grouped = await sql<Record<string, unknown>>`
        SELECT
          ${sql.ref("signer")} AS signer,
          ${metricColumn} AS value
        FROM ${sql.table(metadata.tableName)}
        ${this.buildWhereSql(clauses)}
        GROUP BY ${sql.ref("signer")}
        ORDER BY value DESC, signer ASC
      `.execute(this.db);

      return {
        group_by: params.groupBy,
        instruction: metadata.name,
        metric: params.metric,
        programId,
        rows: this.normalizeRows(grouped.rows),
      };
    }

    const result = await sql<Record<string, unknown>>`
      SELECT ${metricColumn} AS value
      FROM ${sql.table(metadata.tableName)}
      ${this.buildWhereSql(clauses)}
    `.execute(this.db);

    return {
      instruction: metadata.name,
      metric: params.metric,
      programId,
      value: this.normalizeRows(result.rows)[0]?.value ?? null,
    };
  }

  public async listAccountRows(accountName: string, query: Record<string, string>) {
    const { metadata, programId } = this.requireAccountMetadata(accountName);
    const { filters, params } = this.parseAccountListQuery(query);
    const clauses = this.buildAccountWhereClauses(metadata, params, filters);
    const orderSql = sql.raw(params.order.toUpperCase());
    const result = await sql<Record<string, unknown>>`
      SELECT *
      FROM ${sql.table(metadata.tableName)}
      ${this.buildWhereSql(clauses)}
      ORDER BY ${sql.ref("slot")} ${orderSql}, ${sql.ref("indexer_row_id")} ${orderSql}
      LIMIT ${params.limit}
    `.execute(this.db);

    return {
      account: metadata.name,
      programId,
      rows: this.normalizeRows(result.rows),
    };
  }

  public async listLatestAccountRows(accountName: string, query: Record<string, string>) {
    const { metadata, programId } = this.requireAccountMetadata(accountName);
    const { filters, params } = this.parseAccountListQuery(query);
    const clauses = this.buildAccountWhereClauses(metadata, params, filters);
    const orderSql = sql.raw(params.order.toUpperCase());
    const result = await sql<Record<string, unknown>>`
      WITH ranked_rows AS (
        SELECT
          *,
          ROW_NUMBER() OVER (
            PARTITION BY ${sql.ref("pubkey")}
            ORDER BY ${sql.ref("slot")} DESC, ${sql.ref("indexer_row_id")} DESC
          ) AS row_rank
        FROM ${sql.table(metadata.tableName)}
        ${this.buildWhereSql(clauses)}
      )
      SELECT *
      FROM ranked_rows
      WHERE ${sql.ref("row_rank")} = 1
      ORDER BY ${sql.ref("slot")} ${orderSql}, ${sql.ref("indexer_row_id")} ${orderSql}
      LIMIT ${params.limit}
    `.execute(this.db);

    return {
      account: metadata.name,
      programId,
      rows: this.normalizeRows(result.rows).map(({ row_rank: _rowRank, ...row }) => row),
    };
  }

  public async getProgramStats() {
    const context = this.getProgramContext();
    const instructionStats: Array<{
      count: string;
      latestSlot: string | null;
      name: string;
      uniqueSigners: string;
    }> = [];
    const accountStats: Array<{
      count: string;
      latestSlot: string | null;
      name: string;
      uniquePubkeys: string;
    }> = [];

    for (const instruction of context.instructions.values()) {
      const result = await sql<Record<string, unknown>>`
        SELECT
          COUNT(*)::text AS count,
          COUNT(DISTINCT ${sql.ref("signer")})::text AS unique_signers,
          MAX(${sql.ref("slot")})::text AS latest_slot
        FROM ${sql.table(instruction.tableName)}
      `.execute(this.db);

      const row = this.normalizeRows(result.rows)[0] ?? {};

      instructionStats.push({
        count: (row.count as string | undefined) ?? "0",
        latestSlot: (row.latest_slot as string | null | undefined) ?? null,
        name: instruction.name,
        uniqueSigners: (row.unique_signers as string | undefined) ?? "0",
      });
    }

    for (const account of context.accounts.values()) {
      const result = await sql<Record<string, unknown>>`
        SELECT
          COUNT(*)::text AS count,
          COUNT(DISTINCT ${sql.ref("pubkey")})::text AS unique_pubkeys,
          MAX(${sql.ref("slot")})::text AS latest_slot
        FROM ${sql.table(account.tableName)}
      `.execute(this.db);

      const row = this.normalizeRows(result.rows)[0] ?? {};

      accountStats.push({
        count: (row.count as string | undefined) ?? "0",
        latestSlot: (row.latest_slot as string | null | undefined) ?? null,
        name: account.name,
        uniquePubkeys: (row.unique_pubkeys as string | undefined) ?? "0",
      });
    }

    return {
      accountCount: context.accounts.size,
      accounts: accountStats,
      instructionCount: context.instructions.size,
      instructions: instructionStats,
      programId: context.programId,
    };
  }

  private getProgramContext() {
    const metadata = this.programs.getMetadata();
    const instructions = new Map<string, InstructionMetadata>();
    const accounts = new Map<string, AccountMetadata>();

    for (const instruction of metadata.idl.instructions) {
      instructions.set(instruction.name, this.buildInstructionMetadata(instruction, metadata.typesMap));
    }

    for (const account of metadata.idl.accounts ?? []) {
      const accountMetadata = this.buildAccountMetadata(account.name, metadata.typesMap);

      if (accountMetadata) {
        accounts.set(account.name, accountMetadata);
      }
    }

    return {
      accounts,
      instructions,
      programId: metadata.programId,
    };
  }

  private buildInstructionMetadata(
    instruction: IdlInstruction,
    typesMap: TypeMap,
  ): InstructionMetadata {
    const args = new Map<string, InstructionArgMetadata>();

    for (const arg of instruction.args) {
      const fieldName = arg.name;
      const columnName = toSnakeCase(fieldName);
      const { sqlType } = mapIdlTypeToColumn(arg.type as IdlType, typesMap);

      args.set(fieldName, {
        columnName,
        fieldName,
        filterKind: this.getFilterKind(sqlType),
        sqlType,
      });
    }

    return {
      args,
      name: instruction.name,
      tableName: `instructions_${toSnakeCase(instruction.name)}`,
    };
  }

  private buildAccountMetadata(accountName: string, typesMap: TypeMap): AccountMetadata | null {
    const accountType = typesMap.get(accountName);

    if (!accountType || accountType.type.kind !== "struct") {
      return null;
    }

    const fields = new Map<string, AccountFieldMetadata>();

    for (const field of accountType.type.fields ?? []) {
      if (typeof field !== "object" || field === null || !("name" in field)) {
        continue;
      }

      const fieldName = field.name;
      const columnName = toSnakeCase(fieldName);
      const { sqlType } = mapIdlTypeToColumn(field.type as IdlType, typesMap);

      fields.set(fieldName, {
        columnName,
        fieldName,
        filterKind: this.getFilterKind(sqlType),
        sqlType,
      });
    }

    return {
      fields,
      name: accountName,
      tableName: `accounts_${toSnakeCase(accountName)}`,
    };
  }

  private getFilterKind(sqlType: string): InstructionArgMetadata["filterKind"] {
    if (
      sqlType === "SMALLINT" ||
      sqlType === "INTEGER" ||
      sqlType === "BIGINT" ||
      sqlType === "REAL" ||
      sqlType === "DOUBLE PRECISION" ||
      sqlType.startsWith("NUMERIC")
    ) {
      return "numeric";
    }

    if (sqlType === "BOOLEAN" || sqlType === "TEXT" || sqlType.startsWith("VARCHAR")) {
      return "scalar";
    }

    return "unsupported";
  }

  private requireInstructionMetadata(instructionName: string) {
    const context = this.getProgramContext();
    const metadata = context.instructions.get(instructionName);

    if (!metadata) {
      throw new NotFoundException(`Unknown instruction '${instructionName}'`);
    }

    return {
      metadata,
      programId: context.programId,
    };
  }

  private requireAccountMetadata(accountName: string) {
    const context = this.getProgramContext();
    const metadata = context.accounts.get(accountName);

    if (!metadata) {
      throw new NotFoundException(`Unknown account '${accountName}'`);
    }

    return {
      metadata,
      programId: context.programId,
    };
  }

  private parseListQuery(query: Record<string, string>) {
    const limitRaw = query.limit;
    const orderRaw = query.order?.toLowerCase();
    const limit = limitRaw ? Number(limitRaw) : LIST_LIMIT_DEFAULT;

    if (!Number.isInteger(limit) || limit < 1 || limit > LIST_LIMIT_MAX) {
      throw new BadRequestException(
        `limit must be an integer between 1 and ${LIST_LIMIT_MAX}`,
      );
    }

    if (orderRaw && orderRaw !== "asc" && orderRaw !== "desc") {
      throw new BadRequestException("order must be 'asc' or 'desc'");
    }

    return {
      filters: this.parseArgFilters(query),
      params: {
        fromSlot: this.parseOptionalBigInt(query.from_slot, "from_slot"),
        limit,
        order: (orderRaw as QueryOrder | undefined) ?? "desc",
        signer: query.signer,
        toSlot: this.parseOptionalBigInt(query.to_slot, "to_slot"),
        txSignature: query.tx_signature,
      } satisfies ListInstructionQuery,
    };
  }

  private parseAggregateQuery(query: Record<string, string>) {
    const metricRaw = query.metric?.toLowerCase();
    const groupByRaw = query.group_by;

    if (
      metricRaw !== "count" &&
      metricRaw !== "sum" &&
      metricRaw !== "avg" &&
      metricRaw !== "min" &&
      metricRaw !== "max"
    ) {
      throw new BadRequestException("metric must be one of count, sum, avg, min, max");
    }

    if (groupByRaw && groupByRaw !== "signer") {
      throw new BadRequestException("group_by must be 'signer'");
    }

    return {
      filters: this.parseArgFilters(query),
      params: {
        field: query.field,
        fromSlot: this.parseOptionalBigInt(query.from_slot, "from_slot"),
        groupBy: groupByRaw as "signer" | undefined,
        metric: metricRaw,
        signer: query.signer,
        toSlot: this.parseOptionalBigInt(query.to_slot, "to_slot"),
        txSignature: query.tx_signature,
      } satisfies AggregateInstructionQuery,
    };
  }

  private parseAccountListQuery(query: Record<string, string>) {
    const limitRaw = query.limit;
    const orderRaw = query.order?.toLowerCase();
    const limit = limitRaw ? Number(limitRaw) : LIST_LIMIT_DEFAULT;

    if (!Number.isInteger(limit) || limit < 1 || limit > LIST_LIMIT_MAX) {
      throw new BadRequestException(
        `limit must be an integer between 1 and ${LIST_LIMIT_MAX}`,
      );
    }

    if (orderRaw && orderRaw !== "asc" && orderRaw !== "desc") {
      throw new BadRequestException("order must be 'asc' or 'desc'");
    }

    return {
      filters: this.parseNamedFilters(query, "field."),
      params: {
        fromSlot: this.parseOptionalBigInt(query.from_slot, "from_slot"),
        limit,
        order: (orderRaw as QueryOrder | undefined) ?? "desc",
        pubkey: query.pubkey,
        toSlot: this.parseOptionalBigInt(query.to_slot, "to_slot"),
      } satisfies ListAccountQuery,
    };
  }

  private parseArgFilters(query: Record<string, string>): ParsedFilter[] {
    return this.parseNamedFilters(query, "arg.");
  }

  private parseNamedFilters(query: Record<string, string>, prefix: string): ParsedFilter[] {
    const filters: ParsedFilter[] = [];

    for (const [key, value] of Object.entries(query)) {
      if (!key.startsWith(prefix)) {
        continue;
      }

      const suffix = key.slice(prefix.length);
      const segments = suffix.split(".");

      if (segments.length === 0 || segments.length > 2 || !segments[0]) {
        throw new BadRequestException(`Invalid filter '${key}'`);
      }

      const [fieldName, operatorRaw] = segments;
      const operator = (operatorRaw ?? "eq") as FilterOperator;

      if (operator !== "eq" && operator !== "gte" && operator !== "lte") {
        throw new BadRequestException(`Unsupported operator '${operator}' for filter '${key}'`);
      }

      filters.push({
        column: fieldName,
        operator,
        value,
      });
    }

    return filters;
  }

  private parseOptionalBigInt(value: string | undefined, fieldName: string): bigint | undefined {
    if (!value) {
      return undefined;
    }

    if (!/^-?\d+$/.test(value)) {
      throw new BadRequestException(`${fieldName} must be a valid integer`);
    }

    return BigInt(value);
  }

  private buildWhereClauses(
    instruction: InstructionMetadata,
    params: Pick<ListInstructionQuery, "fromSlot" | "signer" | "toSlot" | "txSignature">,
    argFilters: ParsedFilter[],
  ) {
    const clauses = [];

    if (params.signer) {
      clauses.push(sql`${sql.ref("signer")} = ${params.signer}`);
    }

    if (params.txSignature) {
      clauses.push(sql`${sql.ref("tx_signature")} = ${params.txSignature}`);
    }

    if (params.fromSlot !== undefined) {
      clauses.push(sql`${sql.ref("slot")} >= ${params.fromSlot.toString()}`);
    }

    if (params.toSlot !== undefined) {
      clauses.push(sql`${sql.ref("slot")} <= ${params.toSlot.toString()}`);
    }

    for (const filter of argFilters) {
      const arg = instruction.args.get(filter.column);

      if (!arg) {
        throw new BadRequestException(`Unknown instruction argument '${filter.column}'`);
      }

      if (arg.filterKind === "unsupported") {
        throw new BadRequestException(
          `Filtering is not supported for argument '${filter.column}'`,
        );
      }

      if (arg.filterKind === "scalar" && filter.operator !== "eq") {
        throw new BadRequestException(
          `Only equality filters are supported for argument '${filter.column}'`,
        );
      }

      const normalizedValue = this.normalizeFilterValue(arg, filter.value, "Argument");
      const column = sql.ref(arg.columnName);

      if (filter.operator === "eq") {
        clauses.push(sql`${column} = ${normalizedValue}`);
      } else if (filter.operator === "gte") {
        clauses.push(sql`${column} >= ${normalizedValue}`);
      } else {
        clauses.push(sql`${column} <= ${normalizedValue}`);
      }
    }

    return clauses;
  }

  private buildAccountWhereClauses(
    account: AccountMetadata,
    params: Pick<ListAccountQuery, "fromSlot" | "pubkey" | "toSlot">,
    fieldFilters: ParsedFilter[],
  ) {
    const clauses = [];

    if (params.pubkey) {
      clauses.push(sql`${sql.ref("pubkey")} = ${params.pubkey}`);
    }

    if (params.fromSlot !== undefined) {
      clauses.push(sql`${sql.ref("slot")} >= ${params.fromSlot.toString()}`);
    }

    if (params.toSlot !== undefined) {
      clauses.push(sql`${sql.ref("slot")} <= ${params.toSlot.toString()}`);
    }

    for (const filter of fieldFilters) {
      const field = account.fields.get(filter.column);

      if (!field) {
        throw new BadRequestException(`Unknown account field '${filter.column}'`);
      }

      if (field.filterKind === "unsupported") {
        throw new BadRequestException(`Filtering is not supported for field '${filter.column}'`);
      }

      if (field.filterKind === "scalar" && filter.operator !== "eq") {
        throw new BadRequestException(
          `Only equality filters are supported for field '${filter.column}'`,
        );
      }

      const normalizedValue = this.normalizeFilterValue(field, filter.value, "Field");
      const column = sql.ref(field.columnName);

      if (filter.operator === "eq") {
        clauses.push(sql`${column} = ${normalizedValue}`);
      } else if (filter.operator === "gte") {
        clauses.push(sql`${column} >= ${normalizedValue}`);
      } else {
        clauses.push(sql`${column} <= ${normalizedValue}`);
      }
    }

    return clauses;
  }

  private normalizeFilterValue(
    field: InstructionArgMetadata | AccountFieldMetadata,
    rawValue: string,
    label: "Argument" | "Field",
  ): boolean | string {
    if (field.filterKind === "numeric") {
      if (!/^-?\d+(\.\d+)?$/.test(rawValue)) {
        throw new BadRequestException(`${label} '${field.fieldName}' expects a numeric value`);
      }

      return rawValue;
    }

    if (field.sqlType === "BOOLEAN") {
      if (rawValue !== "true" && rawValue !== "false") {
        throw new BadRequestException(`${label} '${field.fieldName}' expects a boolean value`);
      }

      return rawValue === "true";
    }

    return rawValue;
  }

  private buildWhereSql(clauses: ReturnType<typeof sql>[]) {
    return clauses.length > 0 ? sql`WHERE ${sql.join(clauses, sql` AND `)}` : sql``;
  }

  private getMetricColumn(metric: AggregateMetric, instruction: InstructionMetadata, field?: string) {
    if (metric === "count") {
      return sql`COUNT(*)::text`;
    }

    if (!field) {
      throw new BadRequestException("field is required for sum, avg, min, and max metrics");
    }

    const arg = instruction.args.get(field);

    if (!arg) {
      throw new BadRequestException(`Unknown instruction argument '${field}'`);
    }

    if (arg.filterKind !== "numeric") {
      throw new BadRequestException(`Metric '${metric}' requires a numeric argument`);
    }

    const column = sql.ref(arg.columnName);

    if (metric === "sum") {
      return sql`COALESCE(SUM(${column}), 0)::text`;
    }

    if (metric === "avg") {
      return sql`AVG(${column})::text`;
    }

    if (metric === "min") {
      return sql`MIN(${column})::text`;
    }

    return sql`MAX(${column})::text`;
  }

  private normalizeRows(rows: Record<string, unknown>[]) {
    return rows.map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key,
          typeof value === "bigint" ? value.toString() : value,
        ]),
      ),
    );
  }
}
