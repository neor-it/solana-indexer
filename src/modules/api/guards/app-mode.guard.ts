import { Inject, Injectable } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";

import { AppConfigService } from "../../config/config.service.js";

@Injectable()
export class AppModeGuard implements CanActivate {
  public constructor(
    @Inject(AppConfigService)
    private readonly config: AppConfigService,
  ) {}

  public canActivate(_context: ExecutionContext): boolean {
    return this.config.getAppMode() === "api";
  }
}
