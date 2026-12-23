import { z } from 'zod';

/** Everything the app reads from the environment. A missing or invalid value stops startup. */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),

  DATABASE_URL: z.string().min(1),
  /** Connections in the pool. */
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  /** Supabase and most hosted Postgres require TLS: set true there. */
  DATABASE_SSL: z.stringbool().default(false),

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
});

export type Env = z.infer<typeof envSchema>;
