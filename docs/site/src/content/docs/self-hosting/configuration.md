---
title: Configuration
description: Every environment variable RecipeVault reads.
---

RecipeVault is configured with environment variables, set in `.env` next to `docker-compose.yml`.
`.env.example` lists them all with comments. The app refuses to start if a required one is missing
or invalid, and says which.

After changing `.env`, apply it with `docker compose up -d`.

## Required

| Variable | Description |
|---|---|
| `POSTGRES_PASSWORD` | Password of the `recipevault` database user. Compose builds `DATABASE_URL` from it. |
| `JWT_SECRET` | Signs sign-in tokens. At least 32 characters. Changing it signs everyone out. |
| `ADMIN_USERNAME` | The admin's username. The admin exists only here, not in the database. |
| `ADMIN_PASSWORD` | The admin's password, at least 8 characters. |

## Image

| Variable | Default | Description |
|---|---|---|
| `RECIPEVAULT_TAG` | `latest` | Which tag of `ghcr.io/mark7888/recipes-vault` Compose runs: `latest`, a version (`1.2.3`, `1.2`, `1`) or `beta`. Apply it with `docker compose pull && docker compose up -d`. → [Image tags](/recipes-vault/self-hosting/docker/#image-tags) |

## Server

| Variable | Default | Description |
|---|---|---|
| `PUBLIC_BASE_URL` | *(empty)* | The public address, e.g. `https://recipes.example.com`. Only needed for link previews when the reverse proxy doesn't forward `Host` and `X-Forwarded-Proto`. |
| `TRUST_PROXY` | *(empty)* | How many reverse proxies to trust for the client IP: `1`, `true`, a hop count, or a comma-separated list of proxy IPs/subnets. → [Behind a reverse proxy](/recipes-vault/self-hosting/reverse-proxy/) |
| `API_RATE_LIMIT_PER_MINUTE` | `240` | Requests per minute per account, on top of the broad per-IP ceiling. A signed-in user's browser and all of their API keys draw on this one budget. |
| `PORT` | `3000` | Port inside the container. |
| `IMAGES_DIR` | `/data/images` | Where photos are stored inside the container. |
| `DATABASE_URL` | *(set by Compose)* | PostgreSQL connection string. Set it yourself only when running outside Docker Compose. |

## Capturing

| Variable | Default | Description |
|---|---|---|
| `FETCH_TIMEOUT_MS` | `10000` | How long to wait for a recipe page. |
| `FETCH_MAX_BYTES` | `10485760` | Largest recipe page fetched (10 MB). |

## AI assistant

All optional; without `OPENROUTER_API_KEY` the assistant doesn't exist. →
[Set up the AI assistant](/recipes-vault/self-hosting/ai/)

| Variable | Default | Description |
|---|---|---|
| `OPENROUTER_API_KEY` | *(empty)* | Your key from [openrouter.ai/keys](https://openrouter.ai/keys). Empty turns the assistant off for everyone. |
| `OPENROUTER_MODEL` | `google/gemini-3.1-flash-lite` | Any OpenRouter model slug. It needs image input and structured output support. The default model, and the fallback for any model picked in the admin panel. |
| `OPENROUTER_MODELS` | *(empty)* | Comma-separated globs of further models the [admin panel](/recipes-vault/self-hosting/admin/#ai-model) offers, matched against OpenRouter's live model list (`*` matches anything, a leading `!` excludes), e.g. `google/gemini-*-flash*,!*:free`. Empty offers only `OPENROUTER_MODEL`. |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | Only if you proxy OpenRouter or run a compatible gateway. |
| `AI_MAX_OUTPUT_TOKENS` | `2048` | Output budget per reply. Enough for the default model; reasoning models spend their thinking from this same budget, so raise it (8192 or more) when you switch to one. |
| `AI_TIMEOUT_MS` | `60000` | How long to wait for a reply. |
| `AI_REASONING_EFFORT` | *(empty)* | `none`, `minimal`, `low`, `medium` or `high`: how hard a reasoning model may think, sent to OpenRouter as `reasoning.effort`. Empty leaves it to the model; models without reasoning ignore it. |
| `AI_RATE_LIMIT_PER_MINUTE` | `20` | Requests per user per minute, to protect your credits. |
| `AI_PAGE_MAX_CHARS` | `24000` | How much of a page's text is sent when parsing a URL with AI. |
| `AI_APP_URL` | *(empty)* | Sent to OpenRouter as `HTTP-Referer`. |
| `AI_APP_NAME` | `RecipeVault` | Sent to OpenRouter as `X-Title`. |
