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
| `.github/workflows/`, `scripts/` | CI, the image build and releases (see below). |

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

Before a pull request, run `npm run lint`, `npm run build` and `npm test` in `backend/` and
`frontend/` (the frontend build type-checks too). That is what CI runs, without `--if-present`, so
a missing or misspelled `test` script fails the run instead of silently skipping the tests.

`npm test` runs the [Vitest](https://vitest.dev/) unit tests, which sit next to the module they
cover (`foo.ts` → `foo.test.ts`). They need no database, network or OpenRouter key: Prisma, axios
and DNS are mocked where a module reaches them. In `backend/`, `npm test` also type-checks the
tests, since the build leaves them out of `dist/`. `npm run test:watch` reruns them as you edit.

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

## CI and releases

The workflows in `.github/workflows/`:

| Workflow | Runs on | What it does |
|---|---|---|
| **CI** (`ci.yml`) | Changes to `backend/` or `frontend/` | Lint, build and `npm test` for both, then builds the Docker image (`docker.yml`) for `linux/amd64` and `linux/arm64`, each on a native runner, and joins them into one multi-platform image. |
| **Release** (`release.yml`) | A `vX.Y.Z` tag | Runs CI, publishes the image's version tags and `latest`, then creates the GitHub Release. |
| **Docker cleanup** (`docker-cleanup.yml`) | Daily | Deletes images tagged only `sha-*` after 7 days (`scripts/ghcr-cleanup.sh`). Run it by hand with *dry run* to see what it would delete. |
| **Scripts** (`scripts.yml`) | Changes to `scripts/` | ShellCheck and the scripts' own tests. |
| **API** (`api.yml`), **Docs** (`docs.yml`) | Their own folders | The [API description](#the-api-description) check, and this site. |

The image is pushed to `ghcr.io/mark7888/recipes-vault` only after the checks pass, and only from
the default branch (`beta` and `sha-<commit>`) or a release tag. Pull requests and other branches
build it as a check and push nothing. → [Image tags](/recipes-vault/self-hosting/docker/#image-tags)

To release, tag a commit on `master` and push the tag:

```sh
git tag v1.2.3
git push origin v1.2.3
```

The release is titled *RecipeVault 1.2.3*; its notes are GitHub's generated list of the pull
requests merged since the previous release. A tag with a suffix (`v1.3.0-rc.1`) makes a
pre-release, which moves neither `latest` nor the `1.3` / `1` image tags. A tag that isn't on
`master` fails the release.

## Adding a site parser

Most sites need nothing: RecipeVault reads their schema.org JSON-LD. A parser is for a site whose
structured data is missing or wrong.

1. Add `backend/src/parsers/sites/<site>.parser.ts` exporting a `Parser`: its `domain` (without
   `www.`) and a `parse(html, url)` that returns a `ParsedRecipe`. Use `cheerio`, as the existing
   parsers do, and the shared helpers in `backend/src/parsers/helpers.ts` for the page's JSON-LD
   (durations, servings, images, steps with sections) and for splitting free-text ingredient lines.
2. Return ingredients split into `amount`, `unit` and `name` where the page allows, so they scale.
   Insert `{ type: 'section', title }` entries where the page groups ingredients or steps.
3. Register it in `backend/src/parsers/registry.ts`.
4. Save a real recipe page from the site, trimmed to the parts the parser reads, as
   `backend/src/parsers/sites/__fixtures__/<site>.html` (note the source URL in a comment at the
   top), and test the parser against it in `<site>.parser.test.ts`.
5. List it on the [Supported sites](/recipes-vault/supported-sites/) page.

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
