import { Controller, Get, Inject, Param, Query, UseGuards } from "@nestjs/common";

import type {
  InstructionAggregateQueryDto,
  InstructionListQueryDto,
} from "../dto/instruction-query.dto.js";
import { AppModeGuard } from "../guards/app-mode.guard.js";
import { QueryService } from "../../query/services/query.service.js";

@Controller("/api/v1/instructions")
@UseGuards(AppModeGuard)
export class InstructionsController {
  public constructor(
    @Inject(QueryService)
    private readonly queryService: QueryService,
  ) {}

  @Get(":name")
  public async listInstructionRows(
    @Param("name") name: string,
    @Query() query: InstructionListQueryDto,
  ) {
    return this.queryService.listInstructionRows(name, query);
  }

  @Get(":name/aggregate")
  public async aggregateInstructionRows(
    @Param("name") name: string,
    @Query() query: InstructionAggregateQueryDto,
  ) {
    return this.queryService.aggregateInstructionRows(name, query);
  }
}
