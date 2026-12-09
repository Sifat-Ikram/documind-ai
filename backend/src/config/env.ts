import { z } from 'zod';

/**
 * Supported AI providers. All of them speak the OpenAI chat-completions API,
 * so switching provider only changes the base URL, the key and the model ids.
 * `custom` is for any other OpenAI-compatible gateway (Azure OpenAI proxy,
 * LiteLLM, vLLM, Groq, Together, DeepSeek, ...).
 */
export const AI_PROVIDERS = [
  'openrouter',
  'openai',
  'gemini',
  'custom',
] as const;

export type AiProviderName = (typeof AI_PROVIDERS)[number];

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    // An empty or zero PORT would bind a random port (some hosts export PORT=0),
    // so those values fall back to 4000 and the range stays bounded.
    PORT: z.preprocess(
      (value) =>
        value === '' || value === 0 || value === '0' ? undefined : value,
      z.coerce.number().int().min(1).max(65535).default(4000),
    ),
    /** Name shown to the AI provider and used by the UI copy. */
    APP_NAME: z.string().min(1).default('DocuMind AI'),
    CRON_SECRET: z.string().min(16).optional(),
    FRONTEND_URL: z.string().min(1).default('http://localhost:3000'),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    DATABASE_URL_UNPOOLED: z.string().optional(),

    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    JWT_ACCESS_EXPIRES_SECONDS: z.coerce.number().int().min(5).default(1800),
    JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().min(1).default(30),
    REFRESH_GRACE_SECONDS: z.coerce.number().int().min(0).default(20),

    CLOUDINARY_CLOUD_NAME: z
      .string()
      .min(1, 'CLOUDINARY_CLOUD_NAME is required'),
    CLOUDINARY_API_KEY: z.string().min(1, 'CLOUDINARY_API_KEY is required'),
    CLOUDINARY_API_SECRET: z
      .string()
      .min(1, 'CLOUDINARY_API_SECRET is required'),

    // --- AI provider (provider agnostic) -------------------------------
    AI_PROVIDER: z.enum(AI_PROVIDERS).default('openrouter'),
    /** Optional override; defaults are known per provider (see ai-provider.ts). */
    AI_BASE_URL: z.string().min(1).optional(),
    AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).default(60_000),

    // --- OpenRouter (the only source of the key and the model) ---------
    /** Key for the provider. Comes from the deployment environment only. */
    OPENROUTER_API_KEY: z
      .string()
      .min(1, 'OPENROUTER_API_KEY is required'),
    /** Primary model id. */
    OPENROUTER_MODEL: z.string().min(1, 'OPENROUTER_MODEL is required'),
    /** Comma separated models tried when the primary one is rate limited. */
    OPENROUTER_FALLBACK_MODELS: z.string().optional(),

    AI_MAX_DOCUMENT_CHARS: z.coerce.number().int().min(1000).default(40000),
    CHAT_CONTEXT_CHARS: z.coerce.number().int().min(2000).default(12000),

    GENERATE_GUEST_PER_BROWSER: z.coerce.number().int().min(1).default(3),
    GENERATE_GUEST_POOL: z.coerce.number().int().min(1).default(15),
    GENERATE_USER_LIMIT: z.coerce.number().int().min(1).default(10),

    // --- Error/trace monitoring (NestJS Observe, optional) ----------------
    /** Issued by https://observe.nestjs.com; without both values nothing is sent. */
    OBSERVE_APP_KEY: z.string().min(1).optional(),
    OBSERVE_APP_SECRET: z.string().min(1).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.AI_PROVIDER === 'custom' && !env.AI_BASE_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['AI_BASE_URL'],
        message: 'AI_BASE_URL is required when AI_PROVIDER=custom',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${message}`);
  }
  return parsed.data;
}
