import { maskEmailPii, type JsonObject } from '@personal-os/contracts';
import type { AiEvidenceService } from './ai-evidence.service';
import { toJsonObject } from '../capabilities/ai-capability-json';
import type { EmailTextViewMasking } from '../email/ai-email-ai-views';

type ReviewQueueItem = Awaited<
  ReturnType<AiEvidenceService['reviewQueue']>
>['items'][number];

function maskedEmailText(text: string, masking: EmailTextViewMasking): string {
  return maskEmailPii({
    text,
    holderNames: masking.holderNames,
    holderEmails: masking.holderEmails,
    preserveEmailDomains: masking.preserveEmailDomains,
  });
}

/** La cola manda solo lo mínimo para revisar: sin huellas ni dominios internos. */
export function reviewQueueItemView(
  item: ReviewQueueItem,
  masking: EmailTextViewMasking = {},
): JsonObject {
  return toJsonObject({
    id: item.id,
    receivedAt: item.receivedAt,
    fromAddress: maskedEmailText(item.fromAddress, masking),
    subject: maskedEmailText(item.subject, masking),
    processingStatus: item.processingStatus,
    partition: item.partition,
    status: item.status,
    semanticType: item.semanticType,
    routes: [...item.routes],
    confidence: item.confidence,
    verification: item.verification
      ? {
          verdict: item.verification.verdict,
          labels: item.verification.labels,
          notes: item.verification.notes,
          createdAt: item.verification.createdAt,
        }
      : null,
  });
}

type AnalysisRun = Awaited<ReturnType<AiEvidenceService['listRuns']>>[number];

/** Una corrida con sus versiones, marcas de agua y métricas, sin fechas crudas. */
export function analysisRunView(run: AnalysisRun): JsonObject {
  return toJsonObject({
    id: run.id,
    datasetId: run.datasetId,
    mode: run.mode,
    status: run.status,
    observationSequence: run.observationSequence,
    verificationSequence: run.verificationSequence,
    consentRevision: run.consentRevision,
    reproductionStatus: run.reproductionStatus,
    missingEvidence: run.missingEvidence,
    projectorVersion: run.projectorVersion,
    policyVersion: run.policyVersion,
    pipelineVersion: run.pipelineVersion,
    detectorVersion: run.detectorVersion,
    promptVersion: run.promptVersion,
    schemaVersion: run.schemaVersion,
    configuration: run.configuration,
    metrics: run.metrics,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    error: run.error,
  });
}
