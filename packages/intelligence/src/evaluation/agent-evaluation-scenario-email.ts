import type { EvaluationReadResults } from './agent-evaluation-turn';

const MESSAGE_ID = '8e8e8e8e-8e8e-4e8e-8e8e-8e8e8e8e8e';
const PROPOSAL_ID = '7d7d7d7d-7d7d-4d7d-8d7d-7d7d7d7d7d7d';

/** Resultados de lectura del escenario para el correo y sus propuestas. */
export const EMAIL_READ_RESULTS: EvaluationReadResults = {
  ai_email_dashboard_get: () => ({
    connection: { connected: true, emailAddress: 'qa@example.com' },
    counters: { importedMessages: 12, recentMessages: 4 },
    receivedRange: {
      firstMessageAt: '2026-11-01T10:00:00.000Z',
      latestMessageAt: '2026-12-07T10:00:00.000Z',
    },
  }),
  ai_email_message_list: () => ({
    items: [
      {
        id: MESSAGE_ID,
        subject: 'Consumo con tarjeta',
        fromAddress: 'alertas@bhd.com.do',
        receivedAt: '2026-12-07T10:00:00.000Z',
        processingStatus: 'PROCESSED',
        classification: { provider: 'Groq', model: 'modelo' },
      },
    ],
    hasMore: false,
    nextCursor: null,
  }),
  ai_email_message_get: () => ({
    id: MESSAGE_ID,
    subject: 'Consumo con tarjeta',
    fromAddress: 'alertas@bhd.com.do',
    receivedAt: '2026-12-07T10:00:00.000Z',
    processingStatus: 'PROCESSED',
    classification: { semanticType: 'FIN_TRANSACTION', relevance: true },
  }),
  ai_email_usage_get: () => ({
    range: { days: 7, from: '2026-12-01', to: '2026-12-07' },
    totals: { calls: 4, succeeded: 4, failed: 0 },
    caps: { perMinute: 20 },
  }),
  ai_email_dataset_get: () => ({
    id: 'dataset-1',
    name: 'EMAIL_V1',
    partitions: { TRAIN: 10, VALIDATION: 1, HOLDOUT: 1 },
  }),
  ai_email_connection_diagnostics: () => ({
    configured: true,
    provider: 'GMAIL',
    scopes: ['gmail.readonly'],
    status: 'ready',
  }),
  ai_email_connect_link: () => ({
    authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  }),
  ai_product_proposal_list: () => ({
    proposals: [
      {
        id: PROPOSAL_ID,
        productType: 'ACCOUNT',
        status: 'PENDING',
        draft: {
          name: 'Cuenta BHD ****0016',
          lastFour: '0016',
          currency: 'DOP',
          institution: { name: 'BHD' },
        },
      },
    ],
  }),
  ai_email_sample_import_status: () => ({
    id: 'sample-import-1',
    status: 'COMPLETED',
    dryRun: true,
    progress: { processed: 1, total: 1 },
  }),
};
