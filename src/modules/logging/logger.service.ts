import { Injectable } from "@nestjs/common";
import type { LoggerService, LogLevel } from "@nestjs/common";
import pino, { stdTimeFunctions, type Logger as PinoLogger } from "pino";

const LOG_LEVELS: LogLevel[] = ["fatal", "error", "warn", "log", "debug", "verbose"];
const DEFAULT_CONTEXT = "Application";

type JsonValue = boolean | number | string | null | JsonValue[] | { [key: string]: JsonValue };
type LogBindings = Record<string, JsonValue>;
type PinoLevel = "fatal" | "error" | "warn" | "info" | "debug" | "trace";

@Injectable()
export class AppLogger implements LoggerService {
  private enabledLevels: Set<LogLevel>;
  private readonly logger: PinoLogger;

  public constructor(level: string) {
    this.enabledLevels = new Set(AppLogger.resolveLogLevels(level));
    this.logger = pino({
      base: {
        service: "indexer",
      },
      formatters: {
        level: (label) => ({ level: label }),
      },
      level: AppLogger.toPinoLevel(level),
      messageKey: "message",
      timestamp: stdTimeFunctions.isoTime,
    });
  }

  public log(message: unknown, ...optionalParams: unknown[]): void {
    this.write("log", "info", message, optionalParams);
  }

  public error(message: unknown, ...optionalParams: unknown[]): void {
    this.write("error", "error", message, optionalParams);
  }

  public warn(message: unknown, ...optionalParams: unknown[]): void {
    this.write("warn", "warn", message, optionalParams);
  }

  public debug(message: unknown, ...optionalParams: unknown[]): void {
    this.write("debug", "debug", message, optionalParams);
  }

  public verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.write("verbose", "trace", message, optionalParams);
  }

  public fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.write("fatal", "fatal", message, optionalParams);
  }

  public setLogLevels(levels: LogLevel[]): void {
    this.enabledLevels = new Set(levels);
  }

  private static resolveLogLevels(level: string): LogLevel[] {
    const normalizedLevel = level.toLowerCase() as LogLevel;
    const startIndex = LOG_LEVELS.indexOf(normalizedLevel);

    if (startIndex === -1) {
      return ["log", "warn", "error", "fatal"];
    }

    return LOG_LEVELS.slice(0, startIndex + 1);
  }

  private static toPinoLevel(level: string): PinoLevel {
    switch (level.toLowerCase()) {
      case "fatal":
        return "fatal";
      case "error":
        return "error";
      case "warn":
        return "warn";
      case "debug":
        return "debug";
      case "verbose":
        return "trace";
      case "log":
      default:
        return "info";
    }
  }

  private write(
    nestLevel: LogLevel,
    pinoLevel: PinoLevel,
    message: unknown,
    optionalParams: unknown[],
  ): void {
    if (!this.enabledLevels.has(nestLevel)) {
      return;
    }

    const entry = this.parseEntry(message, optionalParams, nestLevel === "error");
    this.logger[pinoLevel](entry.bindings, entry.message);
  }

  private parseEntry(
    message: unknown,
    optionalParams: unknown[],
    allowErrorStack: boolean,
  ): { bindings: LogBindings; message: string } {
    const bindings: LogBindings = {};
    let context = DEFAULT_CONTEXT;
    let stack: string | undefined;

    for (const param of optionalParams) {
      if (this.isBindingsCandidate(param)) {
        Object.assign(bindings, AppLogger.normalizeBindings(param));
        continue;
      }

      if (typeof param === "string") {
        if (allowErrorStack && stack === undefined && this.looksLikeStack(param)) {
          stack = param;
          continue;
        }

        context = param;
      }
    }

    if (context) {
      bindings.context = context;
    }

    if (stack) {
      bindings.stack = stack;
    }

    if (message instanceof Error) {
      bindings.err = AppLogger.normalizeError(message);
      return {
        bindings,
        message: message.message,
      };
    }

    if (this.isBindingsCandidate(message)) {
      Object.assign(bindings, AppLogger.normalizeBindings(message));
      return {
        bindings,
        message: this.extractMessage(bindings),
      };
    }

    return {
      bindings,
      message: AppLogger.stringifyMessage(message),
    };
  }

  private extractMessage(bindings: LogBindings): string {
    const candidate = bindings.message ?? bindings.msg ?? bindings.event;

    if (typeof candidate === "string" && candidate.length > 0) {
      return candidate;
    }

    return "Log entry";
  }

  private looksLikeStack(value: string): boolean {
    return value.includes("\n") || value.startsWith("Error:");
  }

  private isBindingsCandidate(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Error);
  }

  private static normalizeBindings(value: Record<string, unknown>): LogBindings {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, AppLogger.normalizeValue(entry)]),
    );
  }

  private static normalizeError(error: Error): JsonValue {
    return {
      message: error.message,
      name: error.name,
      stack: error.stack ?? null,
    };
  }

  private static normalizeValue(value: unknown): JsonValue {
    if (value === null || typeof value === "string" || typeof value === "boolean") {
      return value;
    }

    if (typeof value === "number") {
      return Number.isFinite(value) ? value : String(value);
    }

    if (typeof value === "bigint") {
      return value.toString();
    }

    if (value instanceof Error) {
      return AppLogger.normalizeError(value);
    }

    if (Array.isArray(value)) {
      return value.map((entry) => AppLogger.normalizeValue(entry));
    }

    if (typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [key, AppLogger.normalizeValue(entry)]),
      );
    }

    return String(value);
  }

  private static stringifyMessage(message: unknown): string {
    if (typeof message === "string") {
      return message;
    }

    if (message instanceof Error) {
      return message.message;
    }

    if (
      typeof message === "number" ||
      typeof message === "boolean" ||
      typeof message === "bigint" ||
      typeof message === "symbol"
    ) {
      return String(message);
    }

    return "Log entry";
  }
}
