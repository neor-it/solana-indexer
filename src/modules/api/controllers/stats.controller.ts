import { Controller, Get, Inject, UseGuards } from "@nestjs/common";

import { QueryService } from "../../query/services/query.service.js";
import { AppModeGuard } from "../guards/app-mode.guard.js";

@Controller("/api/v1")
@UseGuards(AppModeGuard)
export class StatsController {
  public constructor(
    @Inject(QueryService)
    private readonly queryService: QueryService,
  ) {}

  @Get("stats")
  public async getProgramStats() {
    return this.queryService.getProgramStats();
  }
}
