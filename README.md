[![Docs](https://github.com/Mark7888/recipes-vault/actions/workflows/docs.yml/badge.svg)](https://github.com/Mark7888/recipes-vault/actions/workflows/docs.yml)

# RecipeVault

Keep the recipe, skip the ads.

A self-hosted, invite-only recipe box. Paste a link from any recipe site and
RecipeVault keeps the title, ingredients, steps, times and photos — clean,
ad-free and on your own server.

**📖 Documentation: [mark7888.github.io/recipes-vault](https://mark7888.github.io/recipes-vault/)**

![The RecipeVault library](docs/site/src/assets/screenshots/library.webp)

## What you get

- **Capture from any link** — paste a URL, prefix it with your domain in the
  address bar, or share it from your phone. [→](https://mark7888.github.io/recipes-vault/guides/capture/)
- **Cook from it** — scale to any multiple and send what you're missing to the
  shopping list. [→](https://mark7888.github.io/recipes-vault/guides/cooking/)
- **Share it** — collections with Owner / Editor / Viewer roles, a recipe book
  that follows your library, and public links that unfurl in messengers.
  [→](https://mark7888.github.io/recipes-vault/guides/collections/)
- **Optional AI assistant** — chat your way to a recipe, parse stubborn pages,
  rework a saved recipe. Off until the admin enables it per user.
  [→](https://mark7888.github.io/recipes-vault/guides/ai-assistant/)

Node.js + Express, React, PostgreSQL; installable as a PWA.

## Quick start

```sh
git clone https://github.com/Mark7888/recipes-vault.git recipevault
cd recipevault
cp .env.example .env    # set POSTGRES_PASSWORD, JWT_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD
docker compose up --build -d
```

Then put it behind your reverse proxy and create the first invite link on
`/admin` — [guide](https://mark7888.github.io/recipes-vault/self-hosting/docker/).
Every setting: [Configuration](https://mark7888.github.io/recipes-vault/self-hosting/configuration/).

## Development

Local setup, the repository layout and adding a site parser:
[Development](https://mark7888.github.io/recipes-vault/contributing/development/).

The documentation site is in [`docs/site/`](docs/site/) (Starlight):
`cd docs/site && npm ci && npm run dev`.
