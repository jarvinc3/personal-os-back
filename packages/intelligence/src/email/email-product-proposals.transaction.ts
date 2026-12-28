export type ProposalSignalTransaction = {
  readonly movementClass: string | null;
  readonly accountNumberLast4: string | null;
  readonly last4: string | null;
  readonly currency: string | null;
  readonly merchant: string | null;
  readonly serviceProvider: string | null;
  readonly serviceName: string | null;
  readonly serviceDescription: string | null;
};

export function readTransaction(payload: unknown): ProposalSignalTransaction {
  const fields = readTransactionFields(payload);
  if (!fields) {
    return emptyTransaction();
  }
  return {
    movementClass: readString(fields, 'movementClass'),
    accountNumberLast4: readString(fields, 'accountNumberLast4'),
    last4: readString(fields, 'last4'),
    currency: readString(fields, 'currency'),
    merchant: readString(fields, 'merchant'),
    serviceProvider: readString(fields, 'serviceProvider'),
    serviceName: readString(fields, 'serviceName'),
    serviceDescription: readString(fields, 'serviceDescription'),
  };
}

function readTransactionFields(
  payload: unknown,
): Record<string, unknown> | null {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    Array.isArray(payload)
  ) {
    return null;
  }
  const transaction = (payload as Record<string, unknown>).transaction;
  if (
    typeof transaction !== 'object' ||
    transaction === null ||
    Array.isArray(transaction)
  ) {
    return null;
  }
  return transaction as Record<string, unknown>;
}

function emptyTransaction(): ProposalSignalTransaction {
  return {
    movementClass: null,
    accountNumberLast4: null,
    last4: null,
    currency: null,
    merchant: null,
    serviceProvider: null,
    serviceName: null,
    serviceDescription: null,
  };
}

function readString(
  fields: Record<string, unknown>,
  key: string,
): string | null {
  const value = fields[key];
  return typeof value === 'string' ? value : null;
}
