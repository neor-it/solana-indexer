import { Inject, Injectable } from "@nestjs/common";
import type { Idl } from "@coral-xyz/anchor";

import { AppConfigService } from "../../config/config.service.js";
import { parseIdlFile } from "../program.utils.js";

@Injectable()
export class IdlRegistryService {
  private idl: Idl | undefined;

  public constructor(@Inject(AppConfigService) private readonly config: AppConfigService) {}

  public getIdl(): Idl {
    if (!this.idl) {
      this.idl = parseIdlFile(this.config.getProgramIdlPath());
    }

    return this.idl;
  }
}
