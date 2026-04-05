import { Module } from "@nestjs/common";

import { PersistenceModule } from "../persistence/persistence.module.js";
import { ProgramModule } from "../program/program.module.js";
import { SchemaModule } from "../schema/schema.module.js";
import { SolanaModule } from "../solana/solana.module.js";
import { AccountSnapshotService } from "./services/account-snapshot.service.js";
import { BackfillService } from "./services/backfill.service.js";
import { CheckpointService } from "./services/checkpoint.service.js";
import { InstructionDecodeService } from "./services/instruction-decode.service.js";
import { IndexerRuntimeService } from "./services/indexer-runtime.service.js";
import { RealtimeService } from "./services/realtime.service.js";
import { SignatureDiscoveryService } from "./services/signature-discovery.service.js";
import { TransactionFetchService } from "./services/transaction-fetch.service.js";
import { TransactionProcessorService } from "./services/transaction-processor.service.js";

@Module({
  imports: [PersistenceModule, ProgramModule, SchemaModule, SolanaModule],
  providers: [
    AccountSnapshotService,
    BackfillService,
    CheckpointService,
    IndexerRuntimeService,
    InstructionDecodeService,
    RealtimeService,
    SignatureDiscoveryService,
    TransactionFetchService,
    TransactionProcessorService,
  ],
  exports: [IndexerRuntimeService],
})
export class IndexerModule {}
