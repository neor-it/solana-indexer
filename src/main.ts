import "reflect-metadata";

import { NestFactory } from "@nestjs/core";

import { AppModule } from "./app.module.js";
import { AppConfigService } from "./modules/config/config.service.js";
import { IndexerRuntimeService } from "./modules/indexer/services/indexer-runtime.service.js";
import { AppLogger } from "./modules/logging/logger.service.js";

const bootstrap = async () => {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  });

  const logger = app.get(AppLogger);
  app.useLogger(logger);
  app.enableShutdownHooks();

  const config = app.get(AppConfigService);
  const mode = config.getAppMode();

  await app.init();

  if (mode === "api") {
    const port = config.getHttpPort();
    await app.listen(port);

    logger.log(
      {
        event: "api_runtime_ready",
        mode,
        port,
      },
      "Bootstrap",
    );
    return;
  }

  try {
    await app.get(IndexerRuntimeService).start();
  } finally {
    await app.close();
  }
};

bootstrap().catch((error: unknown) => {
  const fallbackLogger = new AppLogger(process.env.LOG_LEVEL ?? "info");
  fallbackLogger.fatal(
    {
      err: error instanceof Error ? error : new Error(String(error)),
      event: "application_bootstrap_failed",
    },
    "Bootstrap",
  );
  process.exitCode = 1;
});
