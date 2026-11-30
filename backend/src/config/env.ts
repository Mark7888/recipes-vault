import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  ADMIN_USERNAME: z.string().min(1),
  ADMIN_PASSWORD: z.string().min(8),
  IMAGES_DIR: z.string().default('./data/images'),
  // Public origin of the deployment (e.g. https://recipes.example.com). Only
  // needed for the absolute URLs in link previews, and only when the reverse
  // proxy in front of the app does not forward X-Forwarded-Proto / Host.
  // An empty value is the same as unset — Docker Compose always passes the
  // variable through, set or not.
  PUBLIC_BASE_URL: z.union([z.url(), z.literal('')]).optional(),
  // Express "trust proxy" setting, needed behind a reverse proxy so rate limits
  // apply to the real client IP. "true", a hop count like "1", or a list of
  // proxy addresses/subnets. Unset or empty: trust nothing.
  TRUST_PROXY: z.string().optional(),
  FETCH_TIMEOUT_MS: z.coerce.number().default(10000),
  FETCH_MAX_BYTES: z.coerce.number().default(10 * 1024 * 1024), // 10MB

  // ── Rate limiting ──
  // Requests per minute per account, on top of the broad per-IP ceiling. A
  // user's browser session and every API key they own draw on this one budget,
  // so a key buys no extra throughput.
  API_RATE_LIMIT_PER_MINUTE: z.coerce.number().default(240),

  // ── AI recipe assistant (OpenRouter) ──
  // Leaving OPENROUTER_API_KEY empty disables the assistant entirely: the API
  // reports it as unavailable and the frontend hides the chat option.
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_BASE_URL: z.url().default('https://openrouter.ai/api/v1'),
  // Any OpenRouter model slug — swap it without touching code. The model must
  // support image input and structured (JSON schema) output.
  OPENROUTER_MODEL: z.string().default('google/gemini-3.1-flash-lite'),
  // Which models the admin panel offers next to OPENROUTER_MODEL: comma-
  // separated globs over OpenRouter model ids (`*` matches anything), and a
  // leading `!` excludes. Matched against OpenRouter's live model list, so a
  // newly released model shows up without a restart. Set but empty offers
  // only OPENROUTER_MODEL, which is also the fallback for every pick.
  OPENROUTER_MODELS: z
    .string()
    .default('google/gemini-*-flash*,!*:free')
    .transform((value) => value.split(',').map((p) => p.trim()).filter(Boolean)),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().default(2048),
  AI_TIMEOUT_MS: z.coerce.number().default(60000),
  // How hard a reasoning model may think, passed to OpenRouter as
  // `reasoning.effort`. Unset sends nothing and leaves it to the model. The
  // thinking is billed as output and counts against AI_MAX_OUTPUT_TOKENS.
  AI_REASONING_EFFORT: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.enum(['none', 'minimal', 'low', 'medium', 'high']).optional()
  ),
  // Per-user request budget for the assistant (both chat and extraction).
  AI_RATE_LIMIT_PER_MINUTE: z.coerce.number().default(20),
  // How much of a page's text is handed to the model when a URL is parsed with
  // AI. Keeps the prompt — and its cost — bounded on bloated pages.
  AI_PAGE_MAX_CHARS: z.coerce.number().default(24000),
  // Sent to OpenRouter as HTTP-Referer / X-Title, which is what powers their
  // app leaderboard and makes requests identifiable in the dashboard.
  AI_APP_URL: z.string().optional(),
  AI_APP_NAME: z.string().default('RecipeVault'),
});

export type Env = z.infer<typeof envSchema>;

function validateEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error('Invalid environment variables:\n' + z.prettifyError(result.error));
    process.exit(1);
  }
  return result.data;
}

export const env = validateEnv();
