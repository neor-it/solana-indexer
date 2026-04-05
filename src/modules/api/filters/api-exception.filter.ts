import { Catch, HttpException, HttpStatus } from "@nestjs/common";
import type { ArgumentsHost, ExceptionFilter } from "@nestjs/common";

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  public catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();
    const requestLabel = `${request.method} ${request.url}`;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const message =
        typeof payload === "string"
          ? payload
          : Array.isArray((payload as { message?: unknown }).message)
            ? (payload as { message: string[] }).message.join(", ")
            : ((payload as { message?: string }).message ?? exception.message);

      console.error(`[API] ${requestLabel} failed with HTTP ${status}: ${message}`, exception);

      response.status(status).json({
        error: message,
        path: request.url,
        statusCode: status,
      });
      return;
    }

    console.error(`[API] ${requestLabel} failed with unexpected error`, exception);

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: "Internal server error",
      path: request.url,
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    });
  }
}
