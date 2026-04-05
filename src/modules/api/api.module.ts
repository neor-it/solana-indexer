import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";

import { AppModeGuard } from "./guards/app-mode.guard.js";
import { ApiExceptionFilter } from "./filters/api-exception.filter.js";
import { AccountsController } from "./controllers/accounts.controller.js";
import { InstructionsController } from "./controllers/instructions.controller.js";
import { HealthController } from "./controllers/health.controller.js";
import { RootController } from "./controllers/root.controller.js";
import { StatsController } from "./controllers/stats.controller.js";
import { QueryModule } from "../query/query.module.js";

@Module({
  imports: [QueryModule],
  controllers: [
    AccountsController,
    HealthController,
    InstructionsController,
    RootController,
    StatsController,
  ],
  providers: [
    AppModeGuard,
    {
      provide: APP_FILTER,
      useClass: ApiExceptionFilter,
    },
  ],
})
export class ApiModule {}
