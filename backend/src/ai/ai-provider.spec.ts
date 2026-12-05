import { resolveAiConfig } from './ai-provider';
import type { Env } from '../config/env';

const env = (overrides: Partial<Env> = {}): Env =>
  ({
    AI_PROVIDER: 'openrouter',
    AI_API_KEY: 'sk-test',
    AI_MODEL: 'primary/model',
    AI_FALLBACK_MODELS: 'fallback/one, fallback/two',
    AI_REQUEST_TIMEOUT_MS: 30_000,
    APP_NAME: 'DocuMind AI',
    FRONTEND_URL: 'https://app.example.com',
    ...overrides,
  }) as Env;

describe('resolveAiConfig', () => {
  it('uses the OpenRouter endpoint with attribution headers by default', () => {
    const config = resolveAiConfig(env());
    expect(config.provider).toBe('openrouter');
    expect(config.baseUrl).toBe('https://openrouter.ai/api/v1');
    expect(config.headers['X-Title']).toBe('DocuMind AI');
    expect(config.models).toEqual(['primary/model', 'fallback/one', 'fallback/two']);
  });

  it('switches to another built-in provider without touching the base URL', () => {
    const openai = resolveAiConfig(env({ AI_PROVIDER: 'openai' }));
    expect(openai.baseUrl).toBe('https://api.openai.com/v1');
    expect(openai.headers).toEqual({});

    const gemini = resolveAiConfig(env({ AI_PROVIDER: 'gemini' }));
    expect(gemini.baseUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/',
    );
  });

  it('honours an explicit base URL and keeps the model order', () => {
    const config = resolveAiConfig(
      env({
        AI_PROVIDER: 'custom',
        AI_BASE_URL: 'http://127.0.0.1:11434/v1',
        AI_MODEL: 'llama3',
        AI_FALLBACK_MODELS: 'llama3, mistral',
      }),
    );
    expect(config.baseUrl).toBe('http://127.0.0.1:11434/v1');
    // the primary model is not repeated in the fallback chain
    expect(config.models).toEqual(['llama3', 'mistral']);
  });

  it('falls back to the legacy OpenRouter variables', () => {
    const config = resolveAiConfig(
      env({
        AI_API_KEY: undefined,
        AI_MODEL: undefined,
        AI_FALLBACK_MODELS: undefined,
        OPENROUTER_API_KEY: 'sk-or-legacy',
        OPENROUTER_MODEL: 'legacy/model',
        OPENROUTER_FALLBACK_MODELS: 'legacy/free',
      }),
    );
    expect(config.apiKey).toBe('sk-or-legacy');
    expect(config.models).toEqual(['legacy/model', 'legacy/free']);
  });

  it('fails with a readable error when the configuration is unusable', () => {
    expect(() => resolveAiConfig(env({ AI_API_KEY: undefined }))).toThrow(
      /AI_API_KEY/,
    );
    expect(() =>
      resolveAiConfig(env({ AI_PROVIDER: 'custom', AI_BASE_URL: undefined })),
    ).toThrow(/AI_BASE_URL/);
  });
});
