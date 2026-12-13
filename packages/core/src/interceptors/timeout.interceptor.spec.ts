import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { RequestTimeoutException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { catchError, lastValueFrom, of, timer } from 'rxjs';
import {
  REQUEST_TIMEOUT_CODE,
  TimeoutInterceptor,
} from './timeout.interceptor';

const CONTEXT = {
  getHandler: () => () => undefined,
  getClass: () => class Route {},
} as unknown as ExecutionContext;

const ROUTE_LIMIT_MS = 1_000;
const GLOBAL_LIMIT_MS = 5_000;
/** Later than the limit above, so the response is cut. */
const SLOW_RESPONSE_MS = 1_200;

function createInterceptor(limitMs?: number): TimeoutInterceptor {
  const reflector = {
    getAllAndOverride: () => limitMs,
  } as unknown as Reflector;
  return new TimeoutInterceptor(reflector);
}

/** Resolves with the response or with the error the interceptor raised. */
function settle(
  interceptor: TimeoutInterceptor,
  handle: CallHandler['handle'],
): Promise<unknown> {
  return lastValueFrom(
    interceptor
      .intercept(CONTEXT, { handle } as CallHandler)
      .pipe(catchError((error: unknown) => of(error))),
  );
}

describe('TimeoutInterceptor', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('corta con un error tipado del límite de la ruta', async () => {
    const outcome = settle(createInterceptor(ROUTE_LIMIT_MS), () =>
      timer(SLOW_RESPONSE_MS),
    );

    await jest.advanceTimersByTimeAsync(ROUTE_LIMIT_MS);
    const error = await outcome;

    expect(error).toBeInstanceOf(RequestTimeoutException);
    expect(error).toMatchObject({
      response: {
        code: REQUEST_TIMEOUT_CODE,
        message:
          'La operación superó el límite de 1 s de esta ruta; revisa si el cambio se aplicó antes de repetirla.',
        maxMs: ROUTE_LIMIT_MS,
      },
    });
  });

  it('deja pasar la respuesta que termina antes del límite', async () => {
    const outcome = settle(createInterceptor(ROUTE_LIMIT_MS), () =>
      of({ done: true }),
    );

    await expect(outcome).resolves.toEqual({ done: true });
  });

  it('mantiene los 5 s cuando la ruta no declara límite', async () => {
    const outcome = settle(createInterceptor(undefined), () =>
      timer(GLOBAL_LIMIT_MS + SLOW_RESPONSE_MS),
    );

    await jest.advanceTimersByTimeAsync(GLOBAL_LIMIT_MS);

    await expect(outcome).resolves.toMatchObject({
      response: { maxMs: GLOBAL_LIMIT_MS },
    });
  });
});
