import { Module } from "@nestjs/common";

import { Web3JsSolanaClientAdapter } from "../../infrastructure/solana/web3js/solana-client.adapter.js";
import { SOLANA_CLIENT_PORT } from "./ports/solana-client.port.js";
import { SolanaService } from "./services/solana.service.js";

@Module({
  providers: [
    Web3JsSolanaClientAdapter,
    {
      provide: SOLANA_CLIENT_PORT,
      useExisting: Web3JsSolanaClientAdapter,
    },
    SolanaService,
  ],
  exports: [SOLANA_CLIENT_PORT, SolanaService],
})
export class SolanaModule {}
