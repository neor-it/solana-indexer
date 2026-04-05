import { Controller, Get, Inject, Param, Query, UseGuards } from "@nestjs/common";

import type { AccountListQueryDto } from "../dto/instruction-query.dto.js";
import { AppModeGuard } from "../guards/app-mode.guard.js";
import { QueryService } from "../../query/services/query.service.js";

@Controller("/api/v1/accounts")
@UseGuards(AppModeGuard)
export class AccountsController {
  public constructor(
    @Inject(QueryService)
    private readonly queryService: QueryService,
  ) {}

  @Get(":name")
  public async listAccountRows(@Param("name") name: string, @Query() query: AccountListQueryDto) {
    return this.queryService.listAccountRows(name, query);
  }

  @Get(":name/latest")
  public async listLatestAccountRows(
    @Param("name") name: string,
    @Query() query: AccountListQueryDto,
  ) {
    return this.queryService.listLatestAccountRows(name, query);
  }
}
