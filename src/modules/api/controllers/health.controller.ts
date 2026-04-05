import { Controller, Get, Inject, UseGuards } from "@nestjs/common";

import { ProgramRegistryService } from "../../../modules/program/services/program-registry.service.js";
import { AppModeGuard } from "../guards/app-mode.guard.js";

@Controller()
@UseGuards(AppModeGuard)
export class HealthController {
  public constructor(
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
  ) {}

  @Get("/health")
  public getHealth() {
    return {
      programId: this.programs.getProgramId(),
      status: "ok",
    };
  }
}
