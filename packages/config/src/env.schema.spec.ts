import { parseEnv } from './parse-env';

const validBaseEnv: Record<string, unknown> = {
  DATABASE_URL: 'postgresql://postgres.test:test@localhost:5432/postgres',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
  DATA_ENCRYPTION_KEY: 'test-data-encryption-key-minimum-32-chars!!',
  OAUTH_STATE_SECRET: 'test-oauth-state-secret-minimum-32chars',
  CORS_ORIGIN: 'http://localhost:5173',
  NODE_ENV: 'test',
  GROQ_API_KEY: 'test-groq-key',
};

describe('envSchema Bull Board credentials', () => {
  it('accepts both BULL_BOARD_USER and BULL_BOARD_PASSWORD', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      BULL_BOARD_USER: 'admin',
      BULL_BOARD_PASSWORD: 'secret',
    });

    expect(parsed.BULL_BOARD_USER).toBe('admin');
    expect(parsed.BULL_BOARD_PASSWORD).toBe('secret');
  });

  it('accepts omitting both credentials', () => {
    const parsed = parseEnv(validBaseEnv);

    expect(parsed.BULL_BOARD_USER).toBeUndefined();
    expect(parsed.BULL_BOARD_PASSWORD).toBeUndefined();
  });

  it('rejects only BULL_BOARD_USER set', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        BULL_BOARD_USER: 'admin',
      }),
    ).toThrow(
      /BULL_BOARD_USER and BULL_BOARD_PASSWORD must both be set or both omitted/,
    );
  });

  it('rejects only BULL_BOARD_PASSWORD set', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        BULL_BOARD_PASSWORD: 'secret',
      }),
    ).toThrow(
      /BULL_BOARD_USER and BULL_BOARD_PASSWORD must both be set or both omitted/,
    );
  });

  it('treats empty strings as omitted', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      BULL_BOARD_USER: '  ',
      BULL_BOARD_PASSWORD: '',
    });

    expect(parsed.BULL_BOARD_USER).toBeUndefined();
    expect(parsed.BULL_BOARD_PASSWORD).toBeUndefined();
  });
});

describe('envSchema AI limits', () => {
  it('defaults the AI limits when omitted', () => {
    const parsed = parseEnv(validBaseEnv);

    expect(parsed.MAX_EMAIL_LLM_EXTRACTS).toBe(25);
    expect(parsed.AI_EMAIL_DAILY_TOKEN_BUDGET).toBe(320_000);
    expect(parsed.AI_EMAIL_CLASSIFICATIONS_PER_MINUTE).toBe(20);
    expect(parsed.AI_EMAIL_INITIAL_BUDGET).toBe(500);
    expect(parsed.AI_EMAIL_DAILY_COST_LIMIT_USD).toBe(5);
    expect(parsed.AI_EMAIL_COST_ALERT_RATIO).toBe(0.8);
    expect(parsed.AI_EMAIL_MAX_CONTENT_CHARS).toBe(2_500);
    expect(parsed.AI_EMAIL_MAX_SUBJECT_CHARS).toBe(300);
    expect(parsed.AI_EMAIL_MAX_SENDER_CHARS).toBe(254);
    expect(parsed.AI_PROVIDER_RPM_GROQ).toBe(30);
    expect(parsed.AI_PROVIDER_RPM_OPENROUTER).toBe(20);
    expect(parsed.AI_DAILY_INSIGHT_QUOTA).toBe(20);
    expect(parsed.AI_EMAIL_CLASSIFICATION_BUDGET_MINUTES).toBe(5);
    expect(parsed.AI_EMAIL_SYNC_STALL_MINUTES).toBe(15);
    expect(parsed.AI_DAILY_COST_BUDGET_USD).toBe(1);
  });

  it('reads the per-user AI budget from the environment', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      AI_DAILY_COST_BUDGET_USD: '2.5',
    });

    expect(parsed.AI_DAILY_COST_BUDGET_USD).toBe(2.5);
  });

  it('uses the provisional AI budget when the variable is empty', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      AI_DAILY_COST_BUDGET_USD: '  ',
    });

    expect(parsed.AI_DAILY_COST_BUDGET_USD).toBe(1);
  });

  it('defaults the pilot bank sender list', () => {
    const parsed = parseEnv(validBaseEnv);

    expect(parsed.AI_EMAIL_BANK_SENDER_DOMAINS).toContain('bhd.com.do');
    expect(parsed.AI_EMAIL_BANK_SENDER_DOMAINS).toContain('popularenlinea.com');
    expect(parsed.AI_EMAIL_BANK_SENDER_DOMAINS).toContain('qik.com.do');
    expect(parsed.AI_EMAIL_BANK_SENDER_DOMAINS).toContain('apap.com.do');
    expect(parsed.AI_EMAIL_BANK_SENDER_DOMAINS).toContain('bsc.com.do');
    expect(parsed.AI_EMAIL_BANK_SENDER_DOMAINS).toContain('santacruz.com.do');
    expect(parsed.AI_EMAIL_BANK_SENDER_DOMAINS).toHaveLength(17);
  });

  it('parses the bank sender list and normalizes each domain', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      AI_EMAIL_BANK_SENDER_DOMAINS: ' BHD.com.do, popular.com.do ,,',
    });

    expect(parsed.AI_EMAIL_BANK_SENDER_DOMAINS).toEqual([
      'bhd.com.do',
      'popular.com.do',
    ]);
  });

  it('treats a blank bank sender list as the default', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      AI_EMAIL_BANK_SENDER_DOMAINS: '   ',
    });

    expect(parsed.AI_EMAIL_BANK_SENDER_DOMAINS).toContain('bhd.com.do');
    expect(parsed.AI_EMAIL_BANK_SENDER_DOMAINS).toHaveLength(17);
  });

  it('parses numeric strings', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      MAX_EMAIL_LLM_EXTRACTS: '10',
      AI_EMAIL_DAILY_TOKEN_BUDGET: '250000',
      AI_EMAIL_CLASSIFICATIONS_PER_MINUTE: '5',
      AI_EMAIL_INITIAL_BUDGET: '50',
      AI_EMAIL_DAILY_COST_LIMIT_USD: '2.5',
      AI_EMAIL_COST_ALERT_RATIO: '0.5',
      AI_PROVIDER_RPM_GROQ: '60',
      AI_PROVIDER_RPM_OPENROUTER: '40',
      AI_DAILY_INSIGHT_QUOTA: '5',
      AI_EMAIL_CLASSIFICATION_BUDGET_MINUTES: '3',
      AI_EMAIL_SYNC_STALL_MINUTES: '20',
    });

    expect(parsed.MAX_EMAIL_LLM_EXTRACTS).toBe(10);
    expect(parsed.AI_EMAIL_DAILY_TOKEN_BUDGET).toBe(250_000);
    expect(parsed.AI_EMAIL_CLASSIFICATIONS_PER_MINUTE).toBe(5);
    expect(parsed.AI_EMAIL_INITIAL_BUDGET).toBe(50);
    expect(parsed.AI_EMAIL_DAILY_COST_LIMIT_USD).toBe(2.5);
    expect(parsed.AI_EMAIL_COST_ALERT_RATIO).toBe(0.5);
    expect(parsed.AI_PROVIDER_RPM_GROQ).toBe(60);
    expect(parsed.AI_PROVIDER_RPM_OPENROUTER).toBe(40);
    expect(parsed.AI_DAILY_INSIGHT_QUOTA).toBe(5);
    expect(parsed.AI_EMAIL_CLASSIFICATION_BUDGET_MINUTES).toBe(3);
    expect(parsed.AI_EMAIL_SYNC_STALL_MINUTES).toBe(20);
  });

  it('rejects non-positive limits', () => {
    expect(() =>
      parseEnv({ ...validBaseEnv, MAX_EMAIL_LLM_EXTRACTS: '0' }),
    ).toThrow();
    expect(() =>
      parseEnv({ ...validBaseEnv, AI_EMAIL_DAILY_TOKEN_BUDGET: '0' }),
    ).toThrow();
    expect(() =>
      parseEnv({ ...validBaseEnv, AI_EMAIL_DAILY_COST_LIMIT_USD: '0' }),
    ).toThrow();
    expect(() =>
      parseEnv({ ...validBaseEnv, AI_EMAIL_BANK_SENDER_DOMAINS: ' , ' }),
    ).toThrow();
  });

  it('treats blank limits as the default, matching ai-limits', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      MAX_EMAIL_LLM_EXTRACTS: '',
      AI_EMAIL_DAILY_TOKEN_BUDGET: ' ',
      AI_EMAIL_DAILY_COST_LIMIT_USD: '  ',
      AI_EMAIL_COST_ALERT_RATIO: '',
      AI_DAILY_INSIGHT_QUOTA: '   ',
    });

    expect(parsed.MAX_EMAIL_LLM_EXTRACTS).toBe(25);
    expect(parsed.AI_EMAIL_DAILY_TOKEN_BUDGET).toBe(320_000);
    expect(parsed.AI_EMAIL_DAILY_COST_LIMIT_USD).toBe(5);
    expect(parsed.AI_EMAIL_COST_ALERT_RATIO).toBe(0.8);
    expect(parsed.AI_DAILY_INSIGHT_QUOTA).toBe(20);
  });
});

describe('envSchema Gmail OAuth encryption key', () => {
  it('requires a dedicated key when any Gmail OAuth setting is configured', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        NODE_ENV: 'development',
        AI_GMAIL_CLIENT_ID: 'gmail-client-id',
      }),
    ).toThrow(/AI_GMAIL_TOKEN_ENCRYPTION_KEY is required/);
  });

  it('accepts a dedicated key of at least 32 characters', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      NODE_ENV: 'development',
      AI_GMAIL_CLIENT_ID: 'gmail-client-id',
      AI_GMAIL_CLIENT_SECRET: 'gmail-client-secret',
      AI_GMAIL_REDIRECT_URI:
        'http://localhost:3100/api/intelligence/email/oauth/callback',
      AI_GMAIL_TOKEN_ENCRYPTION_KEY: 'test-gmail-token-encryption-key-32-chars',
      OAUTH_STATE_SECRET: 'test-oauth-state-secret-minimum-32chars',
    });

    expect(parsed.AI_GMAIL_TOKEN_ENCRYPTION_KEY).toBe(
      'test-gmail-token-encryption-key-32-chars',
    );
    expect(parsed.OAUTH_STATE_SECRET).toBe(
      'test-oauth-state-secret-minimum-32chars',
    );
  });

  it('requires the state secret when Gmail is configured', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        NODE_ENV: 'development',
        AI_GMAIL_CLIENT_ID: 'gmail-client-id',
        AI_GMAIL_TOKEN_ENCRYPTION_KEY:
          'test-gmail-token-encryption-key-32-chars',
        OAUTH_STATE_SECRET: undefined,
      }),
    ).toThrow(/OAUTH_STATE_SECRET is required/);
  });

  it('rejects reusing the token encryption key as the state secret', () => {
    const reusedSecret = 'a'.repeat(32);
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        NODE_ENV: 'development',
        AI_GMAIL_CLIENT_ID: 'gmail-client-id',
        AI_GMAIL_TOKEN_ENCRYPTION_KEY: reusedSecret,
        OAUTH_STATE_SECRET: reusedSecret,
      }),
    ).toThrow(/OAUTH_STATE_SECRET must differ/);
  });

  it('requires the state secret in production even without Gmail', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        NODE_ENV: 'production',
        REDIS_URL: 'redis://localhost:6379',
        OAUTH_STATE_SECRET: undefined,
      }),
    ).toThrow(/OAUTH_STATE_SECRET is required/);
  });
});

describe('envSchema PUBLIC_WEB_URL', () => {
  it('accepts a web base URL', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      PUBLIC_WEB_URL: 'https://personal-os-web-one.vercel.app',
    });

    expect(parsed.PUBLIC_WEB_URL).toBe(
      'https://personal-os-web-one.vercel.app',
    );
  });

  it('trims the value and treats a blank string as unset', () => {
    const withSpaces = parseEnv({
      ...validBaseEnv,
      PUBLIC_WEB_URL: '  https://web.example.com  ',
    });
    const blank = parseEnv({ ...validBaseEnv, PUBLIC_WEB_URL: '   ' });

    expect(withSpaces.PUBLIC_WEB_URL).toBe('https://web.example.com');
    expect(blank.PUBLIC_WEB_URL).toBeUndefined();
  });

  it('rejects a value that is not a URL', () => {
    expect(() =>
      parseEnv({ ...validBaseEnv, PUBLIC_WEB_URL: 'personal-os-web' }),
    ).toThrow(/PUBLIC_WEB_URL must be a valid URL/);
  });
});

describe('envSchema Firebase push credential', () => {
  it('accepts the three FCM variables separately', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      FIREBASE_PROJECT_ID: 'personal-os-test',
      FIREBASE_CLIENT_EMAIL: 'push@example.test',
      FIREBASE_PRIVATE_KEY:
        '-----BEGIN PRIVATE KEY-----\\nkey\\n-----END PRIVATE KEY-----\\n',
    });

    expect(parsed.FIREBASE_PROJECT_ID).toBe('personal-os-test');
    expect(parsed.FIREBASE_CLIENT_EMAIL).toBe('push@example.test');
    expect(parsed.FIREBASE_PRIVATE_KEY).toBe(
      '-----BEGIN PRIVATE KEY-----\\nkey\\n-----END PRIVATE KEY-----\\n',
    );
  });

  it('accepts omitting all three variables', () => {
    const parsed = parseEnv(validBaseEnv);

    expect(parsed.FIREBASE_PROJECT_ID).toBeUndefined();
    expect(parsed.FIREBASE_CLIENT_EMAIL).toBeUndefined();
    expect(parsed.FIREBASE_PRIVATE_KEY).toBeUndefined();
  });

  it('ignores the removed service account variables', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      FIREBASE_SERVICE_ACCOUNT_JSON: '{"project_id":"personal-os-test"}',
      FIREBASE_SERVICE_ACCOUNT_PATH: '/tmp/firebase-service-account.json',
    });

    expect(parsed).not.toHaveProperty('FIREBASE_SERVICE_ACCOUNT_JSON');
    expect(parsed).not.toHaveProperty('FIREBASE_SERVICE_ACCOUNT_PATH');
  });
});

describe('envSchema Sentry', () => {
  it('omits Sentry settings when no DSN is set', () => {
    const parsed = parseEnv(validBaseEnv);

    expect(parsed.SENTRY_DSN).toBeUndefined();
    expect(parsed.SENTRY_TRACES_SAMPLE_RATE).toBe(0.1);
  });

  it('accepts a DSN, a token, and a sample rate', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      SENTRY_DSN: 'https://key@o0.ingest.sentry.io/0',
      SENTRY_TRACES_SAMPLE_RATE: '0.5',
      SENTRY_AUTH_TOKEN: 'sntrys_token',
      SENTRY_ORG: 'collado-studios',
      SENTRY_PROJECT: 'personal-os-back',
    });

    expect(parsed.SENTRY_DSN).toBe('https://key@o0.ingest.sentry.io/0');
    expect(parsed.SENTRY_TRACES_SAMPLE_RATE).toBe(0.5);
    expect(parsed.SENTRY_AUTH_TOKEN).toBe('sntrys_token');
  });

  it('falls back to the default sample rate on a blank value', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      SENTRY_TRACES_SAMPLE_RATE: '',
    });

    expect(parsed.SENTRY_TRACES_SAMPLE_RATE).toBe(0.1);
  });

  it('rejects a sample rate outside 0..1', () => {
    expect(() =>
      parseEnv({ ...validBaseEnv, SENTRY_TRACES_SAMPLE_RATE: '1.5' }),
    ).toThrow();
  });
});

describe('envSchema CORS_ORIGIN_PATTERNS', () => {
  const previewPattern =
    '^https://personal-os-web-git-[a-z0-9-]+-collado-studios\\.vercel\\.app$';

  it('accepts anchored preview patterns outside production', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      NODE_ENV: 'development',
      CORS_ORIGIN_PATTERNS: ` ${previewPattern} `,
    });

    expect(parsed.CORS_ORIGIN_PATTERNS).toBe(previewPattern);
  });

  it('treats a blank value as omitted', () => {
    const parsed = parseEnv({ ...validBaseEnv, CORS_ORIGIN_PATTERNS: '  ' });

    expect(parsed.CORS_ORIGIN_PATTERNS).toBeUndefined();
  });

  it('rejects a pattern that is not anchored', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        CORS_ORIGIN_PATTERNS: 'https://personal-os-web-git-.*',
      }),
    ).toThrow(/must be anchored with \^ and \$/);
  });

  it('rejects the variable in production', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        NODE_ENV: 'production',
        REDIS_URL: 'redis://localhost:6379',
        CORS_ORIGIN_PATTERNS: previewPattern,
      }),
    ).toThrow(/CORS_ORIGIN_PATTERNS is not allowed in production/);
  });
});

describe('envSchema AI models per task', () => {
  it('starts every task with the same pair as before', () => {
    const parsed = parseEnv(validBaseEnv);

    expect(parsed.AI_MODEL_GROQ_CHAT).toBe('qwen/qwen3.8-27b');
    expect(parsed.AI_MODEL_OPENROUTER_CHAT).toBe('deepseek/deepseek-v4-flash');
    expect(parsed.AI_MODEL_GROQ_CHAT_SUMMARY).toBe('qwen/qwen3.8-27b');
    expect(parsed.AI_MODEL_OPENROUTER_VIEW_SUGGESTIONS).toBe(
      'deepseek/deepseek-v4-flash',
    );
    expect(parsed.AI_MODEL_GROQ_PROACTIVE_SUGGESTION).toBe('qwen/qwen3.8-27b');
    expect(parsed.AI_MODEL_OPENROUTER_EMAIL_CLASSIFICATION).toBe(
      'deepseek/deepseek-v4-flash',
    );
    expect(parsed.AI_MODEL_GROQ_DEFAULT).toBe('qwen/qwen3.8-27b');
    expect(parsed.AI_MODEL_OPENROUTER_DEFAULT).toBe(
      'deepseek/deepseek-v4-flash',
    );
  });

  it('keeps each task model independent from the rest', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      AI_MODEL_GROQ_CHAT: 'meta-llama/llama-4-scout-17b-16e-instruct',
    });

    expect(parsed.AI_MODEL_GROQ_CHAT).toBe(
      'meta-llama/llama-4-scout-17b-16e-instruct',
    );
    expect(parsed.AI_MODEL_GROQ_VIEW_SUGGESTIONS).toBe('qwen/qwen3.8-27b');
    expect(parsed.AI_MODEL_OPENROUTER_CHAT).toBe('deepseek/deepseek-v4-flash');
  });

  it('treats a blank value as the documented default', () => {
    const parsed = parseEnv({ ...validBaseEnv, AI_MODEL_OPENROUTER_CHAT: ' ' });

    expect(parsed.AI_MODEL_OPENROUTER_CHAT).toBe('deepseek/deepseek-v4-flash');
  });

  it('rejects a model id without a provider or with spaces', () => {
    expect(() =>
      parseEnv({ ...validBaseEnv, AI_MODEL_GROQ_CHAT: 'qwen3.8-27b' }),
    ).toThrow(/AI_MODEL_GROQ_CHAT must look like provider\/model/);
    expect(() =>
      parseEnv({ ...validBaseEnv, AI_MODEL_GROQ_CHAT: 'qwen 3/27b' }),
    ).toThrow(/AI_MODEL_GROQ_CHAT must look like provider\/model/);
  });

  it('trims the configured value', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      AI_MODEL_OPENROUTER_CHAT: '  deepseek/deepseek-v4-flash  ',
    });

    expect(parsed.AI_MODEL_OPENROUTER_CHAT).toBe('deepseek/deepseek-v4-flash');
  });

  it('starts every task with Groq as the primary provider', () => {
    const parsed = parseEnv(validBaseEnv);

    expect(parsed.AI_PRIMARY_PROVIDER_CHAT).toBe('groq');
    expect(parsed.AI_PRIMARY_PROVIDER_CHAT_SUMMARY).toBe('groq');
    expect(parsed.AI_PRIMARY_PROVIDER_VIEW_SUGGESTIONS).toBe('groq');
    expect(parsed.AI_PRIMARY_PROVIDER_PROACTIVE_SUGGESTION).toBe('groq');
    expect(parsed.AI_PRIMARY_PROVIDER_EMAIL_CLASSIFICATION).toBe('groq');
    expect(parsed.AI_PRIMARY_PROVIDER_DEFAULT).toBe('groq');
  });

  it('accepts OpenRouter as the primary provider without case sensitivity', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      AI_PRIMARY_PROVIDER_CHAT: '  OpenRouter  ',
    });

    expect(parsed.AI_PRIMARY_PROVIDER_CHAT).toBe('openrouter');
  });

  it('rejects an unknown primary provider with the variable name', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        AI_PRIMARY_PROVIDER_CHAT: 'anthropic',
      }),
    ).toThrow(/AI_PRIMARY_PROVIDER_CHAT must be groq or openrouter/);
  });

  it('treats a blank primary provider as the documented default', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      AI_PRIMARY_PROVIDER_VIEW_SUGGESTIONS: ' ',
    });

    expect(parsed.AI_PRIMARY_PROVIDER_VIEW_SUGGESTIONS).toBe('groq');
  });
});
