import { z } from 'zod';

/** A blank line in .env (`RESEND_API_KEY=`) means "not set". */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

/** Everything the app reads from the environment. A missing or invalid value stops startup. */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),

    DATABASE_URL: z.string().min(1),
    /** Connections in the pool. Default: 10 on a server that stays running, 2 per copy on Vercel (every busy moment starts more copies). */
    DATABASE_POOL_MAX: optional(z.coerce.number().int().min(1).max(100)),
    /** Supabase and most hosted Postgres require TLS: set true there. */
    DATABASE_SSL: z.stringbool().default(false),
    /**
     * The authority to trust for the database's certificate: a file path or the certificate text. Supabase needs it (use
     * certs/supabase-prod-ca-2021.crt). The certificate is always checked; this only says whom to believe.
     */
    DATABASE_SSL_CA: optional(z.string().min(1)),
    /**
     * Vercel sends this as `Authorization: Bearer <secret>` when its scheduled job calls GET /maintenance/run (news, and deleting the accounts whose 30 days are up) (the news timer cannot run
     * in a function). At least 32 characters (`openssl rand -hex 32`). Without it, that route does not exist.
     */
    CRON_SECRET: optional(z.string().min(32)),

    /** HS256 signing key for access tokens: at least 32 bytes (`openssl rand -base64 32`). */
    JWT_SECRET: z
      .string()
      .refine((value) => Buffer.byteLength(value) >= 32, 'JWT_SECRET must be at least 32 bytes'),
    ACCESS_TOKEN_TTL: z.string().default('15m'),
    /** Idle lifetime of one refresh token; rotating extends it up to the absolute limit. */
    REFRESH_TOKEN_TTL: z.string().default('14d'),
    /** A sign-in's refresh tokens stop working after this, however often they rotate. */
    REFRESH_TOKEN_ABSOLUTE_TTL: z.string().default('60d'),

    /** Browser origins allowed to call the API, comma separated. No default: fail closed. */
    CORS_ORIGINS: z
      .string()
      .min(1)
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url()).min(1)),

    /** Proxies in front of the app, so the client IP (rate limits) is right. 0 = none. */
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    /** Redis, where market data is cached. Local: redis://localhost:6379. Redis Cloud: redis://default:PASSWORD@HOST:PORT (rediss:// if TLS is on). Test with `pnpm check:redis`. */
    REDIS_URL: z.string().regex(/^rediss?:\/\//, 'REDIS_URL must start with redis:// or rediss://'),

    /** Market data providers. A provider without its key is skipped, and its symbols answer "not available". */
    TWELVE_DATA_API_KEY: optional(z.string().min(1)),
    /** More Twelve Data keys (one per free account) to share the load: when one is used up the next is used. */
    TWELVE_DATA_API_KEY_2: optional(z.string().min(1)),
    TWELVE_DATA_API_KEY_3: optional(z.string().min(1)),
    /** News: Currents (general finance news). The central bank feeds need no key. */
    CURRENTS_API_KEY: optional(z.string().trim().min(1)),
    ALPACA_API_KEY_ID: optional(z.string().min(1)),
    ALPACA_API_SECRET_KEY: optional(z.string().min(1)),

    /** The AI assistant: any one key is enough. With none, asking the AI is unavailable and says so. */
    GROQ_API_KEY: optional(z.string().min(1)),
    OPENAI_API_KEY: optional(z.string().min(1)),
    ANTHROPIC_API_KEY: optional(z.string().min(1)),
    /** Which provider is tried first, comma separated; the next is used when one fails. The free one leads. */
    AI_PROVIDERS: z.preprocess(
      (value) => (value === '' || value === undefined ? 'groq,openai,anthropic' : value),
      z
        .string()
        .transform((value) => [...new Set(value.split(',').map((id) => id.trim().toLowerCase()).filter(Boolean))])
        .pipe(z.array(z.enum(['groq', 'openai', 'anthropic'])).min(1)),
    ),
    GROQ_MODEL: z.preprocess((value) => (value === '' ? undefined : value), z.string().default('openai/gpt-oss-120b')),
    OPENAI_MODEL: z.preprocess((value) => (value === '' ? undefined : value), z.string().default('gpt-6.2-sol')),
    ANTHROPIC_MODEL: z.preprocess((value) => (value === '' ? undefined : value), z.string().default('claude-opus-5-6')),

    /** The team's addresses (comma separated): emailed when a trader writes in the support chat, sends feedback or finishes the survey. */
    SUPPORT_TEAM_EMAILS: z.preprocess(
      (value) => value ?? '',
      z
        .string()
        .transform((value) => [...new Set(value.split(',').map((email) => email.trim().toLowerCase()).filter(Boolean))])
        .pipe(z.array(z.email().max(254)).max(20)),
    ),

    /** Messages below this level are not logged: verbose, debug, log, warn, error, fatal. */
    LOG_LEVEL: z.enum(['verbose', 'debug', 'log', 'warn', 'error', 'fatal']).default('log'),
    /** Also append every log line, as JSON, to this file. Not rotated: use logrotate or your host's log tools. */
    LOG_FILE: optional(z.string().min(1)),

    /**
     * The admin dashboard's address, for the links in admin invitations. No trailing slash. Without it (or without email) the super admin cannot
     * invite anyone.
     */
    ADMIN_URL: optional(z.url().transform((value) => value.replace(/\/+$/, ''))),

    /** The product app. Links in emails (verify, reset) point here. No trailing slash. */
    APP_URL: z.url().transform((value) => value.replace(/\/+$/, '')),

    /** Resend API key and the sender address (on a domain verified in Resend). Set both, or neither. */
    RESEND_API_KEY: optional(z.string().min(1)),
    EMAIL_FROM: optional(z.string().min(3)),
  })
  .refine((env) => Boolean(env.ALPACA_API_KEY_ID) === Boolean(env.ALPACA_API_SECRET_KEY), {
    path: ['ALPACA_API_SECRET_KEY'],
    message: 'Set both ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY, or neither',
  })
  .refine(
    (env) => {
      const keys = [env.TWELVE_DATA_API_KEY, env.TWELVE_DATA_API_KEY_2, env.TWELVE_DATA_API_KEY_3].filter(Boolean);
      return new Set(keys).size === keys.length;
    },
    { path: ['TWELVE_DATA_API_KEY_2'], message: 'The Twelve Data keys must be different accounts: the same key twice only counts its calls twice' },
  )
  .refine((env) => !env.DATABASE_SSL_CA || env.DATABASE_SSL, {
    path: ['DATABASE_SSL_CA'],
    message: 'DATABASE_SSL_CA only applies with DATABASE_SSL=true',
  })
  .refine((env) => Boolean(env.RESEND_API_KEY) === Boolean(env.EMAIL_FROM), {
    path: ['EMAIL_FROM'],
    message: 'Set both RESEND_API_KEY and EMAIL_FROM, or neither',
  });

export type Env = z.infer<typeof envSchema>;
