import { BadRequestException, HttpException } from "@nestjs/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

describe("API layer", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("uses the current guard and controller contracts", async () => {
    const { AppModeGuard } = await import("@/modules/api/guards/app-mode.guard.js");
    const { RootController } = await import("@/modules/api/controllers/root.controller.js");
    const { HealthController } = await import("@/modules/api/controllers/health.controller.js");
    const { InstructionsController } = await import(
      "@/modules/api/controllers/instructions.controller.js"
    );
    const { StatsController } = await import("@/modules/api/controllers/stats.controller.js");

    const guard = new AppModeGuard({
      getAppMode: () => "api",
    } as never);
    const blocked = new AppModeGuard({
      getAppMode: () => "indexer",
    } as never);

    expect(guard.canActivate({} as never)).toBe(true);
    expect(blocked.canActivate({} as never)).toBe(false);
    expect(new RootController().getRoot()).toEqual({ ok: true });

    const queryService = {
      aggregateInstructionRows: vi.fn().mockResolvedValue({ value: "3" }),
      getProgramStats: vi.fn().mockResolvedValue({ instructionCount: 2 }),
      listInstructionRows: vi.fn().mockResolvedValue({ rows: [{ amount: "1" }] }),
    };

    const health = new HealthController({
      getProgramId: () => "program-1",
    } as never);
    expect(health.getHealth()).toEqual({ programId: "program-1", status: "ok" });

    const instructions = new InstructionsController(queryService as never);
    await expect(instructions.listInstructionRows("deposit", { limit: "5" })).resolves.toEqual({
      rows: [{ amount: "1" }],
    });
    await expect(
      instructions.aggregateInstructionRows("deposit", { metric: "count" }),
    ).resolves.toEqual({ value: "3" });

    const stats = new StatsController(queryService as never);
    await expect(stats.getProgramStats()).resolves.toEqual({ instructionCount: 2 });
  });

  it("formats handled and unhandled exceptions with the current filter payload", async () => {
    const { ApiExceptionFilter } = await import("@/modules/api/filters/api-exception.filter.js");
    const status = vi.fn().mockReturnThis();
    const json = vi.fn();
    const response = { json, status };
    const request = { method: "GET", url: "/api/v1/instructions/deposit" };
    const host = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    };
    const filter = new ApiExceptionFilter();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    filter.catch(new BadRequestException(["bad", "query"]), host as never);
    expect(status).toHaveBeenLastCalledWith(400);
    expect(json).toHaveBeenLastCalledWith({
      error: "bad, query",
      path: request.url,
      statusCode: 400,
    });

    filter.catch(new Error("boom"), host as never);
    expect(status).toHaveBeenLastCalledWith(500);
    expect(json).toHaveBeenLastCalledWith({
      error: "Internal server error",
      path: request.url,
      statusCode: 500,
    });
    expect(errorSpy).toHaveBeenCalled();

    const httpError = new HttpException("bad request", 400);
    expect(httpError.getStatus()).toBe(400);
  });
});
