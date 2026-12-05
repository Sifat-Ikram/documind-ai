import type { AiProviderName, Env } from '../config/env';

export interface ResolvedAiConfig {
  provider: AiProviderName;
  apiKey: string;
  baseUrl: string;
  /** Primary model first, then the configured fallbacks (deduplicated). */
  models: string[];
  timeoutMs: number;
  /** Provider specific headers (OpenRouter attribution). */
  headers: Record<string, string>;
}

/** OpenAI-compatible endpoints of the providers we support out of the box. */
const DEFAULT_BASE_URLS: Record<Exclude<AiProviderName, 'custom'>, string> = {
  openrouter: 'https://openrouter.ai/api/v1',
  openai: 'https://api.openai.com/v1',
  // Google exposes an OpenAI-compatible surface next to its native API.
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/',
};

type AiEnv = Pick<
  Env,
  | 'AI_PROVIDER'
  | 'AI_API_KEY'
  | 'AI_BASE_URL'
  | 'AI_MODEL'
  | 'AI_FALLBACK_MODELS'
  | 'AI_REQUEST_TIMEOUT_MS'
  | 'OPENROUTER_API_KEY'
  | 'OPENROUTER_MODEL'
  | 'OPENROUTER_FALLBACK_MODELS'
  | 'APP_NAME'
  | 'FRONTEND_URL'
>;

const splitModels = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);

/**
 * Turns the environment into everything the HTTP client needs. Legacy
 * `OPENROUTER_*` variables still work, so existing deployments keep running
 * after the upgrade.
 */
export function resolveAiConfig(env: AiEnv): ResolvedAiConfig {
  const provider = env.AI_PROVIDER ?? 'openrouter';
  const apiKey = env.AI_API_KEY || env.OPENROUTER_API_KEY || '';
  const model = env.AI_MODEL || env.OPENROUTER_MODEL || '';
  const baseUrl =
    env.AI_BASE_URL ||
    (provider === 'custom' ? '' : DEFAULT_BASE_URLS[provider]);

  if (!apiKey) {
    throw new Error(
      'AI_API_KEY (or the legacy OPENROUTER_API_KEY) is required to start the AI client.',
    );
  }
  if (!baseUrl) {
    throw new Error(
      'AI_BASE_URL is required when AI_PROVIDER=custom. Point it at an OpenAI-compatible endpoint.',
    );
  }
  if (!model) {
    throw new Error(
      'AI_MODEL (or the legacy OPENROUTER_MODEL) is required to start the AI client.',
    );
  }

  const fallbacks = splitModels(
    env.AI_FALLBACK_MODELS ?? env.OPENROUTER_FALLBACK_MODELS,
  );
  const models = [model, ...fallbacks.filter((item) => item !== model)];

  return {
    provider,
    apiKey,
    baseUrl,
    models,
    timeoutMs: env.AI_REQUEST_TIMEOUT_MS ?? 60_000,
    headers:
      provider === 'openrouter'
        ? {
            'HTTP-Referer': env.FRONTEND_URL,
            'X-Title': env.APP_NAME,
          }
        : {},
  };
}
