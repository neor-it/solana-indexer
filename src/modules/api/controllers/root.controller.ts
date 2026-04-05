import { Controller, Get, UseGuards } from "@nestjs/common";

import { AppModeGuard } from "../guards/app-mode.guard.js";

@Controller()
@UseGuards(AppModeGuard)
export class RootController {
  @Get("/")
  public getRoot() {
    return { ok: true };
  }
}
