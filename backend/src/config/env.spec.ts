import { envSchema } from './env.js';

const valid = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(32),
  CORS_ORIGINS: 'http://localhost:3000, https://app.example.com',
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

  it.each(['DATABASE_URL', 'JWT_SECRET', 'CORS_ORIGINS'] as const)('refuses a missing %s', (key) => {
    const { [key]: _removed, ...rest } = valid;
    expect(() => envSchema.parse(rest)).toThrow(new RegExp(key));
  });

  it('refuses a CORS origin that is not a URL', () => {
    expect(() => envSchema.parse({ ...valid, CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
  });
});
