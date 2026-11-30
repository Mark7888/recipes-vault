---
title: Set up the AI assistant
description: Configure OpenRouter and enable the assistant per user.
---

The [AI assistant](/recipes-vault/guides/ai-assistant/) is optional and off by default — twice
over: it doesn't exist until you configure a model, and then it stays off for every account until
you enable it per user.

## 1. Configure the model

RecipeVault talks to [OpenRouter](https://openrouter.ai), so you can use any model they offer.
Add your key to `.env`:

```sh
OPENROUTER_API_KEY=sk-or-…
# optional: any OpenRouter slug with image input and structured output
OPENROUTER_MODEL=google/gemini-3.1-flash-lite
```

Apply it with `docker compose up -d`. To switch models without a restart, pick one in the
[admin panel](/recipes-vault/self-hosting/admin/#ai-model). It offers the models matching
`OPENROUTER_MODELS`, which by default are Google's Gemini Flash models:

```sh
# globs over OpenRouter model ids; a leading ! excludes; empty offers only OPENROUTER_MODEL
OPENROUTER_MODELS=google/gemini-*-flash*,!*:free
```

The patterns are matched against OpenRouter's live model list, refreshed hourly, so a newly
released model that matches shows up in the panel by itself. `OPENROUTER_MODEL` stays the default
and the fallback. The other knobs (timeouts, output budget, rate limit, how much of a page
is sent) are in [Configuration](/recipes-vault/self-hosting/configuration/#ai-assistant).

:::caution[Bigger models need a bigger output budget]
`AI_MAX_OUTPUT_TOKENS` defaults to 2048, which suits the default model. Reasoning ("thinking")
models spend their thinking from that same budget and can use all of it before the answer starts:
OpenRouter reports the call as a success, but the assistant says the reply was cut off, and the log
says `AI reply hit the output token limit`. When you switch to such a model, raise
`AI_MAX_OUTPUT_TOKENS` (8192 or more), or set `AI_REASONING_EFFORT=low` to make it think less.
:::

## 2. Enable it for a user

In the [admin panel](/recipes-vault/self-hosting/admin/), find the user under **Users** and press
**Enable AI**. The same button disables it again, effective on their next request.

## What it costs and what it sees

You pay OpenRouter for what the assistant uses. `AI_RATE_LIMIT_PER_MINUTE` (default 20) caps each
user, and `AI_PAGE_MAX_CHARS` bounds how much of a page goes into one parse.

Every AI endpoint needs both a valid sign-in **and** the per-user flag. Pages the AI parses are
fetched through the same guard as a normal capture (no private addresses, same timeout and size
caps). Conversations are never stored on the server.

Each user picks the language the assistant works in under
[Preferences](/recipes-vault/guides/settings/#preferences); new accounts start on their browser's
language.
