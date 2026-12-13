import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  RequestTimeoutException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  Observable,
  TimeoutError,
  catchError,
  throwError,
  timeout,
} from 'rxjs';
import { SECOND_MS } from '@personal-os/contracts';
import { TIMEOUT_MS_KEY } from '../decorators/timeout.decorator';

export { TIMEOUT_MS_KEY };

/** Stable code: the response was cut by the limit, not by a failed handler. */
export const REQUEST_TIMEOUT_CODE = 'REQUEST_TIMEOUT';

/** Every route without its own `@Timeout` is cut here. */
const DEFAULT_TIMEOUT_MS = 5_000;

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const configuredTimeout = this.reflector.getAllAndOverride<number>(
      TIMEOUT_MS_KEY,
      [context.getHandler(), context.getClass()],
    );

    const timeoutMs = configuredTimeout ?? DEFAULT_TIMEOUT_MS;

    return next.handle().pipe(
      timeout(timeoutMs),
      catchError((error: unknown) => {
        if (error instanceof TimeoutError) {
          return throwError(
            () =>
              new RequestTimeoutException({
                code: REQUEST_TIMEOUT_CODE,
                message: timeoutMessage(timeoutMs),
                maxMs: timeoutMs,
              }),
          );
        }
        return throwError(() => error);
      }),
    );
  }
}

/**
 * A cut response does not say whether the work landed: the transaction may
 * still be running. The message names the route's own limit so the client
 * knows how long to wait and that retrying with the same Idempotency-Key is
 * safe.
 */
function timeoutMessage(timeoutMs: number): string {
  const seconds = Math.round(timeoutMs / SECOND_MS);
  return `La operación superó el límite de ${seconds} s de esta ruta; revisa si el cambio se aplicó antes de repetirla.`;
}
