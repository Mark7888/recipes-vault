[![CI](https://github.com/Mark7888/recipes-vault/actions/workflows/ci.yml/badge.svg)](https://github.com/Mark7888/recipes-vault/actions/workflows/ci.yml)
[![Docs](https://github.com/Mark7888/recipes-vault/actions/workflows/docs.yml/badge.svg)](https://github.com/Mark7888/recipes-vault/actions/workflows/docs.yml)
[![Release](https://img.shields.io/github/v/release/Mark7888/recipes-vault)](https://github.com/Mark7888/recipes-vault/releases/latest)

# RecipeVault

Keep the recipe, skip the ads.

A self-hosted, invite-only recipe box. Paste a link from any recipe site and
RecipeVault keeps the title, ingredients, steps, times and photos — clean,
ad-free and on your own server.

**📖 Documentation: [mark7888.github.io/recipes-vault](https://mark7888.github.io/recipes-vault/)**

![The RecipeVault library](docs/site/src/assets/screenshots/library.webp)

## What you get

- **[Capture from any link](https://mark7888.github.io/recipes-vault/guides/capture/)** —
  paste a URL, prefix it with your domain in the address bar, or share it from
  your phone.
- **[Cook from it](https://mark7888.github.io/recipes-vault/guides/cooking/)** —
  scale to any multiple and send what you're missing to the shopping list.
- **[Share it](https://mark7888.github.io/recipes-vault/guides/collections/)** —
  collections with Owner / Editor / Viewer roles, a recipe book that follows
  your library, and public links that unfurl in messengers.
- **[Optional AI assistant](https://mark7888.github.io/recipes-vault/guides/ai-assistant/)** —
  chat your way to a recipe, parse stubborn pages, rework a saved recipe. Off
  until the admin enables it per user.

Node.js + Express, React, PostgreSQL; installable as a PWA.

## Quick start

The image is `ghcr.io/mark7888/recipes-vault` (amd64 and arm64).

```sh
mkdir recipevault && cd recipevault
curl -fsSLO https://raw.githubusercontent.com/Mark7888/recipes-vault/master/docker-compose.yml
curl -fsSL -o .env https://raw.githubusercontent.com/Mark7888/recipes-vault/master/.env.example
# set POSTGRES_PASSWORD, JWT_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD in .env
docker compose up -d
```

Then put it behind your reverse proxy and create the first invite link on
`/admin` — [guide](https://mark7888.github.io/recipes-vault/self-hosting/docker/).
Every setting: [Configuration](https://mark7888.github.io/recipes-vault/self-hosting/configuration/).
Image tags (`latest`, versions, `beta`) and building from source:
[Run with Docker](https://mark7888.github.io/recipes-vault/self-hosting/docker/#image-tags).

## Development

Local setup, the repository layout and adding a site parser:
[Development](https://mark7888.github.io/recipes-vault/contributing/development/).

The documentation site is in [`docs/site/`](docs/site/) (Starlight):
`cd docs/site && npm ci && npm run dev`.
