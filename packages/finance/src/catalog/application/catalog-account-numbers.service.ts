import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import {
  ACCOUNT_NUMBER_MAX_DIGITS,
  ACCOUNT_NUMBER_MIN_DIGITS,
  isBankAccountType,
  normalizeAccountNumber,
} from '../../shared/domain/account-number';
import { CASH_ACCOUNT_TYPE } from '../../shared/domain/cash';
import {
  accountNumberLast4,
  decryptAccountNumber,
  encryptAccountNumber,
  fingerprintAccountNumber,
} from '../../shared/infrastructure/account-number-encryption.util';
import type { AccountNumberColumns } from '../infrastructure/catalog-account.repository';

const LAST_FOUR_PATTERN = /^\d{4}$/;
const PROPOSAL_ACCOUNT_NUMBER_PATTERN = /^[0-9\s-]{4,48}$/;
const REQUIRED_NUMBER_MESSAGE =
  'CHECKING and SAVINGS accounts in this institution require accountNumberLast4 or a full account number';

export type ProposalAccountNumberInput = {
  accountNumber?: string | null;
  lastFour?: string;
};

export type ProposalAccountNumberColumns = {
  ciphertext: string | null;
  hash: string | null;
  lastFour: string;
};

export type NumberColumnsResolution = {
  type: string;
  clearAccountNumber: boolean;
  requested: string | null | undefined;
  requestedLastFour: string | null | undefined;
  existingAccountNumber: string | null;
  existingLastFour: string | null;
  existingType: string;
  numberRequired: boolean;
};

type BuildColumnsInput = {
  type: string;
  raw: string | null | undefined;
  requestedLastFour: string | null | undefined;
  numberRequired: boolean;
};

/**
 * Validates, encrypts and fingerprints account numbers. The plaintext never
 * reaches storage and the key lives only here.
 */
@Injectable()
export class CatalogAccountNumbersService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  private get dataEncryptionKey(): string {
    return this.config.get('DATA_ENCRYPTION_KEY', { infer: true });
  }

  prepareProposalAccountNumber(
    input: ProposalAccountNumberInput,
  ): ProposalAccountNumberColumns {
    const full = this.validatedProposalNumber(input.accountNumber);
    const lastFour = input.lastFour ?? (full ? accountNumberLast4(full) : null);
    this.assertLastFour(lastFour, full);
    return {
      ciphertext: full
        ? encryptAccountNumber(full, this.dataEncryptionKey)
        : null,
      hash: full
        ? fingerprintAccountNumber(full, this.dataEncryptionKey)
        : null,
      lastFour,
    };
  }

  decryptProposalNumber(input: {
    ciphertext: string;
    hash: string | null;
    lastFour: string;
  }): string {
    const plaintext = decryptAccountNumber(
      input.ciphertext,
      this.dataEncryptionKey,
    );
    if (
      fingerprintAccountNumber(plaintext, this.dataEncryptionKey) !==
        input.hash ||
      accountNumberLast4(plaintext) !== input.lastFour
    ) {
      throw new BadRequestException('El número de cuenta cifrado no coincide');
    }
    return plaintext;
  }

  resolveColumns(
    params: NumberColumnsResolution,
  ): AccountNumberColumns | Partial<AccountNumberColumns> {
    if (params.clearAccountNumber) {
      if (params.requestedLastFour) {
        throw new BadRequestException(
          'CASH accounts must not set accountNumberLast4',
        );
      }
      return this.buildColumns({
        type: params.type,
        raw: params.requested,
        requestedLastFour: null,
        numberRequired: false,
      });
    }
    if (params.requested !== undefined) {
      return this.buildColumns({
        type: params.type,
        raw: params.requested,
        requestedLastFour: this.resolveRequestedLastFour(params),
        numberRequired: params.numberRequired,
      });
    }
    if (params.requestedLastFour !== undefined) {
      if (params.requestedLastFour === null) {
        return this.buildColumns({
          type: params.type,
          raw: null,
          requestedLastFour: null,
          numberRequired: params.numberRequired,
        });
      }
      const currentFullNumber = params.existingAccountNumber
        ? decryptAccountNumber(
            params.existingAccountNumber,
            this.dataEncryptionKey,
          )
        : null;
      return this.buildColumns({
        type: params.type,
        raw: currentFullNumber,
        requestedLastFour: params.requestedLastFour,
        numberRequired: params.numberRequired,
      });
    }
    if (
      params.existingType === CASH_ACCOUNT_TYPE &&
      params.type !== CASH_ACCOUNT_TYPE
    ) {
      return this.buildColumns({
        type: params.type,
        raw: null,
        requestedLastFour: params.existingLastFour,
        numberRequired: params.numberRequired,
      });
    }
    if (
      params.numberRequired &&
      !params.existingLastFour &&
      !params.existingAccountNumber
    ) {
      throw new BadRequestException(REQUIRED_NUMBER_MESSAGE);
    }
    return {};
  }

  private resolveRequestedLastFour(
    params: NumberColumnsResolution,
  ): string | null | undefined {
    if (params.requested !== null) {
      return params.requestedLastFour;
    }
    if (params.requestedLastFour === null) {
      return null;
    }
    return params.requestedLastFour ?? params.existingLastFour;
  }

  buildColumns({
    type,
    raw,
    requestedLastFour,
    numberRequired,
  }: BuildColumnsInput): AccountNumberColumns {
    const hasRawAccountNumber = raw != null && raw.trim() !== '';
    const accountNumber = normalizeAccountNumber(raw);
    if (hasRawAccountNumber && !accountNumber) {
      throw new BadRequestException(
        'accountNumber must contain at least one digit',
      );
    }
    if (!isBankAccountType(type)) {
      if (accountNumber || requestedLastFour) {
        throw new BadRequestException(
          'CASH accounts must not set accountNumber or accountNumberLast4',
        );
      }
      return {
        accountNumber: null,
        accountNumberLast4: null,
        accountNumberHash: null,
      };
    }
    this.assertAccountNumberRange(accountNumber);
    const lastFour = this.resolveLastFour(
      accountNumber,
      requestedLastFour,
      numberRequired,
    );
    return {
      accountNumber: accountNumber
        ? encryptAccountNumber(accountNumber, this.dataEncryptionKey)
        : null,
      accountNumberLast4: lastFour,
      accountNumberHash: accountNumber
        ? fingerprintAccountNumber(accountNumber, this.dataEncryptionKey)
        : null,
    };
  }

  private validatedProposalNumber(
    accountNumber: string | null | undefined,
  ): string | null {
    if (
      accountNumber != null &&
      !PROPOSAL_ACCOUNT_NUMBER_PATTERN.test(accountNumber)
    ) {
      throw new BadRequestException(
        'accountNumber solo puede contener dígitos, espacios y guiones',
      );
    }
    const full = normalizeAccountNumber(accountNumber);
    if (
      full &&
      (full.length < ACCOUNT_NUMBER_MIN_DIGITS ||
        full.length > ACCOUNT_NUMBER_MAX_DIGITS)
    ) {
      throw new BadRequestException(
        'accountNumber debe tener de 4 a 34 dígitos',
      );
    }
    return full;
  }

  private assertLastFour(
    lastFour: string | null,
    full: string | null,
  ): asserts lastFour is string {
    if (!lastFour || !LAST_FOUR_PATTERN.test(lastFour)) {
      throw new BadRequestException('lastFour debe tener 4 dígitos');
    }
    if (full && accountNumberLast4(full) !== lastFour) {
      throw new BadRequestException(
        'lastFour debe coincidir con el final del número de cuenta',
      );
    }
  }

  private assertAccountNumberRange(accountNumber: string | null): void {
    if (
      accountNumber &&
      (accountNumber.length < ACCOUNT_NUMBER_MIN_DIGITS ||
        accountNumber.length > ACCOUNT_NUMBER_MAX_DIGITS)
    ) {
      throw new BadRequestException('accountNumber must be 4 to 34 digits');
    }
  }

  private resolveLastFour(
    accountNumber: string | null,
    requestedLastFour: string | null | undefined,
    numberRequired: boolean,
  ): string | null {
    const derivedLastFour = accountNumber ? accountNumber.slice(-4) : null;
    if (
      requestedLastFour != null &&
      !LAST_FOUR_PATTERN.test(requestedLastFour)
    ) {
      throw new BadRequestException('accountNumberLast4 debe tener 4 dígitos');
    }
    if (
      derivedLastFour &&
      requestedLastFour &&
      derivedLastFour !== requestedLastFour
    ) {
      throw new BadRequestException(
        'accountNumberLast4 debe coincidir con el final de accountNumber',
      );
    }
    const lastFour = derivedLastFour ?? requestedLastFour ?? null;
    if (!lastFour && numberRequired) {
      throw new BadRequestException(REQUIRED_NUMBER_MESSAGE);
    }
    return lastFour;
  }
}
