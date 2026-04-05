import { Inject, Injectable } from "@nestjs/common";
import bs58 from "bs58";

import type { DecodedInstruction } from "../indexer.types.js";
import { ProgramRegistryService } from "../../program/services/program-registry.service.js";

@Injectable()
export class InstructionDecodeService {
  public constructor(
    @Inject(ProgramRegistryService)
    private readonly programs: ProgramRegistryService,
  ) {}

  public decode(data: string): DecodedInstruction | null {
    const metadata = this.programs.getMetadata();
    const buffer = this.decodeInstructionData(data);
    const discriminator = buffer.subarray(0, 8).toString("hex");
    const instructionName = metadata.discriminatorMap.get(discriminator);

    if (!instructionName) {
      return null;
    }

    const decoded = metadata.coder.instruction.decode(buffer);

    if (!decoded) {
      return null;
    }

    return {
      data: decoded.data as object,
      name: decoded.name,
    };
  }

  private decodeInstructionData(data: string): Buffer {
    try {
      return Buffer.from(data, "base64");
    } catch {
      return Buffer.from(bs58.decode(data));
    }
  }
}
