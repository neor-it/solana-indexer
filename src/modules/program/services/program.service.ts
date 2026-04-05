import { Inject, Injectable } from "@nestjs/common";

import { AppConfigService } from "../../config/config.service.js";
import { ProgramRegistryService } from "./program-registry.service.js";

@Injectable()
export class ProgramService {
  public constructor(
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(ProgramRegistryService) private readonly programs: ProgramRegistryService,
  ) {}

  public getProgramIdlPath(): string | undefined {
    return this.config.getProgramIdlPath();
  }

  public getProgramId(): string {
    return this.programs.getProgramId();
  }
}
