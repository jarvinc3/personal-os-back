import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  AiCapabilityError,
  type AiDomainErrorCode,
} from '@personal-os/contracts';

/** El texto legible de una excepción HTTP de Nest, sin su envoltorio. */
export function httpErrorMessage(error: {
  getResponse(): unknown;
  message: string;
}): string {
  const response = error.getResponse();
  if (typeof response === 'string') {
    return response;
  }
  if (response !== null && typeof response === 'object') {
    const message = (response as { message?: unknown }).message;
    if (typeof message === 'string') {
      return message;
    }
    if (Array.isArray(message)) {
      return message.map(String).join(', ');
    }
  }
  return error.message;
}

/**
 * Traduce la excepción del dominio al código tipado de la capacidad: un id
 * ajeno o inexistente responde no encontrado, una entrada inválida rechaza los
 * argumentos y un conflicto conserva su código.
 */
export async function runIntelligenceAction<T>({
  notFoundCode,
  conflictCode,
  run,
}: {
  notFoundCode?: AiDomainErrorCode;
  conflictCode?: AiDomainErrorCode;
  run: () => Promise<T>;
}): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AiCapabilityError) {
      throw error;
    }
    if (error instanceof NotFoundException && notFoundCode) {
      throw new AiCapabilityError(notFoundCode, error.message, {
        code: notFoundCode,
      });
    }
    if (error instanceof BadRequestException) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        httpErrorMessage(error),
        {},
      );
    }
    if (error instanceof ConflictException) {
      throw new AiCapabilityError(
        conflictCode ?? 'CAPABILITY_CONFLICT',
        httpErrorMessage(error),
        conflictCode ? { code: conflictCode } : {},
      );
    }
    throw error;
  }
}
