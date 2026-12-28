import { envSchema } from './env.js';

const valid = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(32),
  CORS_ORIGINS: 'http://localhost:3000, https://app.example.com',
  APP_URL: 'https://app.example.com/',
  REDIS_URL: 'redis://localhost:6379',
};

describe('envSchema', () => {
  it('accepts a complete environment and applies defaults', () => {
    const env = envSchema.parse(valid);
    expect(env.PORT).toBe(4000);
    expect(env.ACCESS_TOKEN_TTL).toBe('15m');
    expect(env.DATABASE_SSL).toBe(false);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:3000', 'https://app.example.com']);
  });

  it('refuses a signing secret shorter than 32 bytes', () => {
    expect(() => envSchema.parse({ ...valid, JWT_SECRET: 'too-short' })).toThrow(/JWT_SECRET/);
  });

  it.each(['DATABASE_URL', 'JWT_SECRET', 'CORS_ORIGINS', 'APP_URL', 'REDIS_URL'] as const)('refuses a missing %s', (key) => {
    const { [key]: _removed, ...rest } = valid;
    expect(() => envSchema.parse(rest)).toThrow(new RegExp(key));
  });

  it('takes up to three Twelve Data keys, which must differ', () => {
    const env = envSchema.parse({ ...valid, TWELVE_DATA_API_KEY: 'a', TWELVE_DATA_API_KEY_2: '', TWELVE_DATA_API_KEY_3: 'c' });
    expect(env.TWELVE_DATA_API_KEY_2).toBeUndefined();
    expect(env.TWELVE_DATA_API_KEY_3).toBe('c');
    expect(() => envSchema.parse({ ...valid, TWELVE_DATA_API_KEY: 'a', TWELVE_DATA_API_KEY_2: 'a' })).toThrow(/different accounts/);
  });

  it('takes a certificate authority for the database only when SSL is on', () => {
    expect(envSchema.parse({ ...valid, DATABASE_SSL: 'true', DATABASE_SSL_CA: 'certs/supabase-prod-ca-2021.crt' }).DATABASE_SSL_CA).toBe('certs/supabase-prod-ca-2021.crt');
    expect(envSchema.parse({ ...valid, DATABASE_SSL_CA: '' }).DATABASE_SSL_CA).toBeUndefined();
    expect(() => envSchema.parse({ ...valid, DATABASE_SSL: 'false', DATABASE_SSL_CA: 'certs/x.crt' })).toThrow(/DATABASE_SSL_CA only applies with DATABASE_SSL=true/);
  });

  it('refuses a CORS origin that is not a URL', () => {
    expect(() => envSchema.parse({ ...valid, CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
  });

  it('drops the trailing slash from APP_URL, so links are built cleanly', () => {
    expect(envSchema.parse(valid).APP_URL).toBe('https://app.example.com');
  });

  it('treats blank email settings as not set, and email as optional', () => {
    const env = envSchema.parse({ ...valid, RESEND_API_KEY: '', EMAIL_FROM: '' });
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.EMAIL_FROM).toBeUndefined();
  });

  it('needs both the Resend key and the sender address, or neither', () => {
    expect(() => envSchema.parse({ ...valid, RESEND_API_KEY: 're_x' })).toThrow(/EMAIL_FROM/);
    expect(() => envSchema.parse({ ...valid, EMAIL_FROM: 'Vireo <a@b.co>' })).toThrow(/EMAIL_FROM/);
    expect(envSchema.parse({ ...valid, RESEND_API_KEY: 're_x', EMAIL_FROM: 'Vireo <a@b.co>' }).EMAIL_FROM).toBe('Vireo <a@b.co>');
  });

  it('accepts redis:// and rediss:// (Redis Cloud) and refuses anything else', () => {
    expect(envSchema.parse({ ...valid, REDIS_URL: 'rediss://default:pw@host:6380' }).REDIS_URL).toContain('rediss://');
    expect(() => envSchema.parse({ ...valid, REDIS_URL: 'http://localhost:6379' })).toThrow(/REDIS_URL/);
  });

  it('treats market data keys as optional, and needs both Alpaca keys or neither', () => {
    const env = envSchema.parse({ ...valid, TWELVE_DATA_API_KEY: '', ALPACA_API_KEY_ID: '', ALPACA_API_SECRET_KEY: '' });
    expect(env.TWELVE_DATA_API_KEY).toBeUndefined();
    expect(() => envSchema.parse({ ...valid, ALPACA_API_KEY_ID: 'id' })).toThrow(/ALPACA_API_SECRET_KEY/);
    expect(envSchema.parse({ ...valid, ALPACA_API_KEY_ID: 'id', ALPACA_API_SECRET_KEY: 'secret' }).ALPACA_API_KEY_ID).toBe('id');
  });
});
