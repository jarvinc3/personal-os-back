import {
  maskEmailPii,
  type JsonObject,
  type JsonValue,
} from '@personal-os/contracts';
import { isJsonObject } from '../capabilities/ai-capability-definition';
import { untrustedEmailBlock } from '../shared/untrusted-email';
import type {
  ProposalApprovalView,
  ProposalDiscoveryView,
  ProposalView,
} from './email-product-proposals.types';

export type EmailTextViewMasking = {
  readonly holderNames?: readonly string[];
  readonly holderEmails?: readonly string[];
  readonly preserveEmailDomains?: readonly string[];
};

type MessageProjectionRow = {
  id: string;
  subject: string;
  fromAddress: string;
  fromDomain?: string | null;
  receivedAt: Date | string;
  processingStatus: string;
  classificationProvider?: string | null;
  classificationModel?: string | null;
  classification?: unknown;
};

type ProposalEvidenceLike = ProposalView['evidence'][number];

function dateToIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

/** Un valor de dominio listo para publicarse como JSON, sin fechas ni nulos sueltos. */
function toJsonValue(value: unknown): JsonValue | undefined {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((entry) => toJsonValue(entry) ?? null);
  }
  if (typeof value === 'object') {
    const output: JsonObject = {};
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>,
    )) {
      const converted = toJsonValue(entry);
      if (converted !== undefined) {
        output[key] = converted;
      }
    }
    return output;
  }
  return undefined;
}

export function toJsonObject(value: unknown): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('La capacidad de correo debe devolver un objeto');
  }
  const converted = toJsonValue(value);
  if (!isJsonObject(converted)) {
    throw new Error('La capacidad de correo devolvió un objeto inválido');
  }
  return converted;
}

/** Solo la clasificación mínima del correo; nunca cuerpo ni encabezados. */
export function serializeClassification(value: unknown): JsonObject | null {
  if (!isJsonObject(value)) {
    return null;
  }
  const summary: JsonObject = {};
  if (typeof value.relevance === 'boolean') {
    summary.relevance = value.relevance;
  }
  if (typeof value.semanticType === 'string') {
    summary.semanticType = value.semanticType;
  }
  if (Array.isArray(value.routes)) {
    summary.routes = value.routes.filter(
      (route): route is string => typeof route === 'string',
    );
  }
  if (
    typeof value.confidence === 'number' &&
    Number.isFinite(value.confidence)
  ) {
    summary.confidence = value.confidence;
  }
  return Object.keys(summary).length ? summary : null;
}

function maskedEmailText(text: string, masking: EmailTextViewMasking): string {
  return maskEmailPii({
    text,
    holderNames: masking.holderNames,
    holderEmails: masking.holderEmails,
    preserveEmailDomains: masking.preserveEmailDomains,
  });
}

export function serializeMessageSummary(
  row: MessageProjectionRow,
  masking: EmailTextViewMasking = {},
): JsonObject {
  const classification = serializeClassification(row.classification);
  return {
    id: row.id,
    subject: untrustedEmailBlock(maskedEmailText(row.subject, masking)),
    fromAddress: untrustedEmailBlock(maskedEmailText(row.fromAddress, masking)),
    receivedAt: dateToIso(row.receivedAt),
    processingStatus: row.processingStatus,
    classification: classification ?? {
      provider: row.classificationProvider ?? null,
      model: row.classificationModel ?? null,
    },
  };
}

export function serializeMessageDetail(
  row: MessageProjectionRow,
  masking: EmailTextViewMasking = {},
): JsonObject {
  const classification = serializeClassification(row.classification);
  return {
    id: row.id,
    subject: untrustedEmailBlock(maskedEmailText(row.subject, masking)),
    fromAddress: untrustedEmailBlock(maskedEmailText(row.fromAddress, masking)),
    receivedAt: dateToIso(row.receivedAt),
    processingStatus: row.processingStatus,
    classificationProvider: row.classificationProvider ?? null,
    classificationModel: row.classificationModel ?? null,
    classification,
  };
}

function evidenceMatch(value: unknown): JsonObject | null {
  if (!isJsonObject(value)) {
    return null;
  }
  const match: JsonObject = {};
  for (const key of ['label', 'lastFour', 'side']) {
    const entry = value[key];
    if (typeof entry === 'string') {
      match[key] = entry;
    }
  }
  return Object.keys(match).length ? match : null;
}

function serializeEvidence(
  evidence: ProposalEvidenceLike,
  masking: EmailTextViewMasking,
): JsonObject {
  return {
    messageId: evidence.messageId,
    fromDomain: evidence.fromDomain,
    subject: untrustedEmailBlock(maskedEmailText(evidence.subject, masking)),
    receivedAt: evidence.receivedAt,
    match: evidenceMatch(evidence.match),
  };
}

export function serializeProposalView(
  view: ProposalView,
  masking: EmailTextViewMasking = {},
): JsonObject {
  return {
    id: view.id,
    productType: view.productType,
    status: view.status,
    matchedProductId: view.matchedProductId,
    matchedProductIds: [...view.matchedProductIds],
    draft: {
      productType: view.draft.productType,
      name: view.draft.name,
      lastFour: view.draft.lastFour,
      currency: view.draft.currency,
      accountType: view.draft.accountType,
      cardType: view.draft.cardType,
      network: view.draft.network,
      accountId: view.draft.accountId,
      accountNumberProvided: view.draft.accountNumberProvided,
      institution: {
        name: view.draft.institution.name,
        type: view.draft.institution.type,
        domain: view.draft.institution.domain,
        country: view.draft.institution.country,
        matchedInstitutionId: view.draft.institution.matchedInstitutionId,
        matchedInstitutionIds: [
          ...view.draft.institution.matchedInstitutionIds,
        ],
      },
    },
    approvedProductId: view.approvedProductId,
    createdAt: view.createdAt,
    evidence: view.evidence.map((evidence) =>
      serializeEvidence(evidence, masking),
    ),
  };
}

export function serializeProposalApproval(
  view: ProposalApprovalView,
  masking: EmailTextViewMasking = {},
): JsonObject {
  return {
    proposal: serializeProposalView(view, masking),
    approval: view.approval
      ? {
          duplicate: view.approval.duplicate,
          productId: view.approval.productId,
          reevaluatedSignals: view.approval.reevaluatedSignals,
        }
      : null,
  };
}

export function serializeProposalDiscovery(
  view: ProposalDiscoveryView,
  masking: EmailTextViewMasking = {},
): JsonObject {
  return {
    scanned: view.scanned,
    limit: view.limit,
    limitReached: view.limitReached,
    created: view.created,
    evidenceAdded: view.evidenceAdded,
    ignored: view.ignored,
    alreadyExists: view.alreadyExists,
    ambiguous: view.ambiguous,
    proposals: view.proposals.map((proposal) =>
      serializeProposalView(proposal, masking),
    ),
  };
}
