import { Inject, Injectable } from "@nestjs/common";
import type { OnApplicationShutdown } from "@nestjs/common";

import type { IndexerRuntimeConfig } from "../../config/config.service.js";
import { AppConfigService } from "../../config/config.service.js";
import { AppLogger } from "../../logging/logger.service.js";
import { PersistenceService } from "../../persistence/services/persistence.service.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";
import { SchemaService } from "../../schema/services/schema.service.js";
import { BackfillService } from "./backfill.service.js";
import { RealtimeService } from "./realtime.service.js";

const isAbortError = (error: unknown) =>
  error instanceof Error &&
  (error.name === "AbortError" ||
    error.message === "This operation was aborted" ||
    error.message === "Operation aborted");

@Injectable()
export class IndexerRuntimeService implements OnApplicationShutdown {
  private abortController: AbortController | undefined;
  private started = false;

  public constructor(
    @Inject(AppConfigService)
    private readonly config: AppConfigService,
    @Inject(AppLogger)
    private readonly logger: AppLogger,
    @Inject(PersistenceService)
    private readonly persistence: PersistenceService,
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
    @Inject(SchemaService)
    private readonly schema: SchemaService,
    @Inject(BackfillService)
    private readonly backfill: BackfillService,
    @Inject(RealtimeService)
    private readonly realtime: RealtimeService,
  ) {}

  public async start(): Promise<void> {
    if (this.started) {
      return;
    }

    if (this.config.getAppMode() !== "indexer") {
      throw new Error("Indexer runtime cannot start unless APP_MODE=indexer");
    }

    const programId = this.programs.getProgramId();
    const runtimeConfig = this.config.getIndexerRuntimeConfig();
    this.abortController = new AbortController();

    await this.persistence.migrateToLatest();
    await this.persistence
      .getProgramDefinitionRepository()
      .upsert(programId, this.programs.getIdl());
    await this.schema.ensureReadModelTables();

    this.started = true;
    this.logger.log(
      {
        event: "indexer_runtime_initialized",
        mode: runtimeConfig.kind,
        programId,
      },
      "IndexerRuntimeService",
    );

    try {
      await this.run(runtimeConfig, this.abortController.signal);
    } catch (error) {
      if (!isAbortError(error) || !this.abortController.signal.aborted) {
        throw error;
      }

      this.logger.log(
        {
          event: "indexer_runtime_aborted",
          mode: runtimeConfig.kind,
          programId,
        },
        "IndexerRuntimeService",
      );
    }
  }

  public onApplicationShutdown(): void {
    this.abortController?.abort();
  }

  private async run(config: IndexerRuntimeConfig, abortSignal: AbortSignal): Promise<void> {
    if (config.kind === "realtime") {
      await this.realtime.run(abortSignal);
      return;
    }

    if (config.kind === "backfill-signatures") {
      await this.backfill.runBySignatures(config.signatures, abortSignal);
      return;
    }

    await this.backfill.runBySlotRange(config.slotFrom, config.slotTo, abortSignal);
  }
}
