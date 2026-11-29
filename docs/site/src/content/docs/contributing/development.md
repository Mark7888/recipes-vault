---
title: Development
description: Run RecipeVault locally, the repository layout, and adding a site parser.
---

## Repository layout

| Path | What it is |
|---|---|
| `backend/` | Node.js 24 + Express 5 + TypeScript API, Prisma ORM (`prisma/schema.prisma`). In production it also serves the built web app. |
| `backend/src/parsers/` | Per-site recipe parsers and their registry. |
| `backend/src/services/ai/` | The OpenRouter client and the recipe assistant. |
| `frontend/` | React 19 + Chakra UI v3 + TanStack Query v5 web app (Vite, installable PWA). |
| `docs/site/` | This documentation site (Starlight). |
| `misc/` | The source icon and `icon.py`, which generates the favicon and PWA icons. |
| `docker-compose.yml`, `backend/Dockerfile` | The production setup. |

## Run it locally

You need Node.js 24 and a PostgreSQL 16 database (the Compose `db` service works: add a
`ports: ["5432:5432"]` mapping to it).

```sh
cp .env.example .env          # set DATABASE_URL, JWT_SECRET, ADMIN_*

# API on :3000, restarts on change
cd backend
npm ci
npx prisma db push            # create the schema
npm run dev

# Web app on :5173, proxies /api and /images to :3000
cd ../frontend
npm ci
npm run dev
```

Before a pull request, run `npm run lint` in `backend/` and `frontend/`, and `npm run build` in
`frontend/` (it type-checks too).

### The API description

The server builds its OpenAPI document from the zod schemas that validate each request
(`backend/src/openapi/`, with the schemas in `backend/src/schemas/`) and serves it at
`/api/openapi.json`. This site renders the [API reference](/recipes-vault/api/) from a committed
copy, `docs/site/openapi.json`. After changing an endpoint or a schema, regenerate it and commit the
result; the **API** workflow fails on a stale copy:

```sh
cd backend
npm run openapi          # rewrite docs/site/openapi.json
npm run openapi:check    # what CI runs
```

To build the production image locally with the development frontend bundle (unminified, easier to
debug): `ENVIRONMENT=development docker compose up --build`.

## Adding a site parser

Most sites need nothing: RecipeVault reads their schema.org JSON-LD. A parser is for a site whose
structured data is missing or wrong.

1. Add `backend/src/parsers/sites/<site>.parser.ts` exporting a `Parser`: its `domain` (without
   `www.`) and a `parse(html, url)` that returns a `ParsedRecipe`. Use `cheerio`, as the existing
   parsers do.
2. Return ingredients split into `amount`, `unit` and `name` where the page allows, so they scale.
   Insert `{ type: 'section', title }` entries where the page groups ingredients or steps.
3. Register it in `backend/src/parsers/registry.ts`.
4. List it on the [Supported sites](/recipes-vault/supported-sites/) page.

The fetching (and its SSRF guard) happens before the parser is called; a parser only ever sees
HTML.

## The documentation site

```sh
cd docs/site
npm ci
npm run dev       # http://localhost:4321/recipes-vault/
npm run build     # also checks every internal link
```

Pages are Markdown/MDX in `docs/site/src/content/docs/`; the sidebar is in
`docs/site/astro.config.mjs`. Screenshots live in `docs/site/src/assets/screenshots/`. A push to
`master` that touches `docs/site/` publishes the site through the **Docs** workflow.
