import { Inject, Injectable } from "@nestjs/common";
import type { Kysely } from "kysely";

import type { DatabaseSchema } from "../../../infrastructure/db/kysely/types.js";
import { IndexerCheckpointRepository } from "../../../infrastructure/repositories/indexer-checkpoint.repository.js";
import { AppLogger } from "../../logging/logger.service.js";
import { KYSELY_DB } from "../../persistence/persistence.constants.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";
import { DirectWriteService } from "../../schema/services/direct-write.service.js";
import { SchemaService } from "../../schema/services/schema.service.js";
import { AccountSnapshotService } from "./account-snapshot.service.js";
import { InstructionDecodeService } from "./instruction-decode.service.js";
import { TransactionFetchService } from "./transaction-fetch.service.js";

@Injectable()
export class TransactionProcessorService {
  public constructor(
    @Inject(KYSELY_DB) private readonly db: Kysely<DatabaseSchema>,
    @Inject(AppLogger) private readonly logger: AppLogger,
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
    @Inject(SchemaService)
    private readonly schema: SchemaService,
    @Inject(DirectWriteService)
    private readonly directWrite: DirectWriteService,
    @Inject(IndexerCheckpointRepository)
    private readonly checkpoints: IndexerCheckpointRepository,
    @Inject(TransactionFetchService)
    private readonly transactionFetch: TransactionFetchService,
    @Inject(InstructionDecodeService)
    private readonly instructionDecode: InstructionDecodeService,
    @Inject(AccountSnapshotService)
    private readonly accountSnapshots: AccountSnapshotService,
  ) {}

  public async process(signature: string, abortSignal?: AbortSignal): Promise<boolean> {
    const envelope = await this.transactionFetch.fetch(signature, abortSignal);

    if (!envelope) {
      return false;
    }

    const decodedInstructions = envelope.transactionInstructions.flatMap((instruction) => {
      const decoded = this.instructionDecode.decode(instruction.data);
      return decoded ? [decoded] : [];
    });

    const writableAccounts = this.accountSnapshots.extractWritableAccounts({
      accountKeys: envelope.accountKeys,
      header: envelope.response.transaction.message.header,
      instructions: envelope.transactionInstructions,
      loadedWritableCount: envelope.writableLoadedAddresses.length,
      staticAccountCount: envelope.response.transaction.message.accountKeys.length,
    });
    const decodedAccounts = await this.accountSnapshots.fetchDecodedWritableAccounts(
      writableAccounts,
      abortSignal,
    );

    await this.schema.ensureReadModelTables();

    await this.db.transaction().execute(async (trx) => {
      for (const instruction of decodedInstructions) {
        await this.directWrite.insertInstructionRow({
          executor: trx,
          instruction,
          signer: envelope.signer,
          slot: envelope.processedSlot,
          txSignature: envelope.signature,
        });
      }

      for (const account of decodedAccounts) {
        await this.directWrite.insertAccountRow({
          account,
          executor: trx,
          slot: envelope.processedSlot,
        });
      }

      await this.checkpoints.upsertLastProcessedSlot(
        this.programs.getProgramId(),
        envelope.processedSlot,
        trx,
      );
    });

    this.logger.log(
      {
        accountSnapshotCount: decodedAccounts.length,
        event: "transaction_processed",
        instructionCount: decodedInstructions.length,
        programId: this.programs.getProgramId(),
        signature,
        slot: envelope.processedSlot,
      },
      "TransactionProcessorService",
    );

    return true;
  }
}
