import type {
  FinanceDomainEvent,
  FinanceEventName,
  FinanceEventPayloads,
} from '../contracts';
import { FINANCE_EVENT_VERSION } from '../contracts';

/** Envelope que emite el relay del outbox: la fila y su payload JSON. */
export type EmittedFinanceEvent = {
  eventId?: unknown;
  userId?: unknown;
  aggregateType?: unknown;
  aggregateId?: unknown;
  occurredAt?: unknown;
  [key: string]: unknown;
};

/** Un evento sin identidad no se puede deduplicar: falla en vez de adivinar. */
export function toFinanceDomainEvent<TName extends FinanceEventName>(
  eventName: TName,
  emitted: EmittedFinanceEvent,
): FinanceDomainEvent<TName> {
  if (typeof emitted.eventId !== 'string' || !emitted.eventId) {
    throw new Error(`Finance event ${eventName} arrived without an eventId`);
  }
  return {
    eventId: emitted.eventId,
    eventName,
    version: FINANCE_EVENT_VERSION,
    occurredAt:
      typeof emitted.occurredAt === 'string'
        ? emitted.occurredAt
        : new Date().toISOString(),
    userId: typeof emitted.userId === 'string' ? emitted.userId : null,
    aggregateType:
      typeof emitted.aggregateType === 'string' ? emitted.aggregateType : '',
    aggregateId:
      typeof emitted.aggregateId === 'string' ? emitted.aggregateId : '',
    payload: emitted as unknown as FinanceEventPayloads[TName],
  } as FinanceDomainEvent<TName>;
}
