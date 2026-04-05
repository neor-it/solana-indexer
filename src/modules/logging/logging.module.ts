import { Global, Module } from "@nestjs/common";

import { AppConfigService } from "../config/config.service.js";
import { AppLogger } from "./logger.service.js";

@Global()
@Module({
  providers: [
    {
      provide: AppLogger,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => new AppLogger(config.getLogLevel()),
    },
  ],
  exports: [AppLogger],
})
export class LoggingModule {}
