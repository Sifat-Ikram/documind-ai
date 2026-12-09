import { validateEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(48),
  CLOUDINARY_CLOUD_NAME: 'cloud',
  CLOUDINARY_API_KEY: 'key',
  CLOUDINARY_API_SECRET: 'secret',
  OPENROUTER_API_KEY: 'sk-or-test',
  OPENROUTER_MODEL: 'some/model',
};

describe('validateEnv', () => {
  it('accepts a minimal valid configuration and applies defaults', () => {
    const env = validateEnv(base);
    expect(env.AI_PROVIDER).toBe('openrouter');
    expect(env.PORT).toBe(4000);
    expect(env.AI_REQUEST_TIMEOUT_MS).toBe(60000);
    expect(env.GENERATE_USER_LIMIT).toBe(10);
  });

  it('falls back to 4000 for an empty or zero port', () => {
    expect(validateEnv({ ...base, PORT: '' }).PORT).toBe(4000);
    expect(validateEnv({ ...base, PORT: '0' }).PORT).toBe(4000);
    expect(validateEnv({ ...base, PORT: 0 }).PORT).toBe(4000);
    expect(validateEnv({ ...base, PORT: '8080' }).PORT).toBe(8080);
  });

  it('rejects a missing database url', () => {
    const { DATABASE_URL: _ignored, ...rest } = base;
    expect(() => validateEnv(rest)).toThrow(/DATABASE_URL/);
  });

  it('rejects a short JWT secret', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: 'too-short' })).toThrow(
      /JWT_SECRET/,
    );
  });

  it('requires an OpenRouter key and model', () => {
    const { OPENROUTER_API_KEY: _key, ...withoutKey } = base;
    expect(() => validateEnv(withoutKey)).toThrow(/OPENROUTER_API_KEY/);

    const { OPENROUTER_MODEL: _model, ...withoutModel } = base;
    expect(() => validateEnv(withoutModel)).toThrow(/OPENROUTER_MODEL/);
  });

  it('keeps the OpenRouter values it was given', () => {
    const env = validateEnv(base);
    expect(env.OPENROUTER_API_KEY).toBe('sk-or-test');
    expect(env.OPENROUTER_MODEL).toBe('some/model');
  });

  it('requires a base url for a custom provider', () => {
    expect(() =>
      validateEnv({ ...base, AI_PROVIDER: 'custom' }),
    ).toThrow(/AI_BASE_URL/);

    expect(() =>
      validateEnv({
        ...base,
        AI_PROVIDER: 'custom',
        AI_BASE_URL: 'http://localhost:11434/v1',
      }),
    ).not.toThrow();
  });

  it('rejects an unsupported provider', () => {
    expect(() => validateEnv({ ...base, AI_PROVIDER: 'nope' })).toThrow(
      /AI_PROVIDER/,
    );
  });
});
