# CLAUDE.md

RecipeVault is a self-hosted, invite-only recipe box. One Node.js service
serves the API and the React web app (an installable PWA), backed by
PostgreSQL. Recipes are captured from any URL by the server; an optional AI
assistant (OpenRouter) is off unless configured and enabled per user.

Default branch: `master`.

## Repository layout

| Path | What it is |
|---|---|
| `backend/` | Node.js 24 + Express 5 + TypeScript API, Prisma ORM (`prisma/schema.prisma`). In production it also serves the built frontend from `public/`. |
| `backend/src/parsers/` | Per-site recipe parsers and `registry.ts`. The capture chain is site parser → JSON-LD → title-and-images fallback (`services/parser-dispatch.service.ts`). |
| `backend/src/services/ai/` | OpenRouter client and the recipe assistant. |
| `backend/src/openapi/` | The OpenAPI document, built at runtime from the zod schemas in `src/schemas/` and served at `/api/openapi.json`. |
| `frontend/` | React 19 + Chakra UI v3 + TanStack Query v5 (Vite, `vite-plugin-pwa`). |
| `docs/site/` | User and operator documentation (Starlight), published to https://mark7888.github.io/recipes-vault/. Its API reference is rendered from `docs/site/openapi.json`. |
| `misc/` | The source icon and `icon.py`, which generates the favicon and PWA icons. |
| `docker-compose.yml`, `backend/Dockerfile`, `.env.example` | The production setup. Compose runs the published image `ghcr.io/mark7888/recipes-vault`; `--build` builds it from the checkout. |
| `.github/workflows/`, `scripts/` | CI (`ci.yml` → `docker.yml`), releases (`release.yml`), image retention (`docker-cleanup.yml`, `scripts/ghcr-cleanup.sh`). |
| `INFO.md` | Operator one-off commands (schema push with data loss, origin backfill). |

## Build, lint, run

Node 24.

```sh
cd backend  && npm ci && npm run lint && npm run build && npm test   # tsc
cd frontend && npm ci && npm run lint && npm run build && npm test   # tsc -b + vite build
cd docs/site && npm ci && npm run build                  # also validates every internal link
```

Local dev: PostgreSQL 16, `.env` from `.env.example`, then
`cd backend && npx prisma db push && npm run dev` (API on :3000) and
`cd frontend && npm run dev` (Vite on :5173, proxies `/api` and `/images`).
Production: `docker compose pull && docker compose up -d` (or `up --build -d`
from source); the container runs
`prisma db push` on start, so schema changes apply automatically.

CI runs `npm test` as is (no `--if-present`, so a broken `test` script fails
CI). Lint, both builds and `npm test` must pass before pushing.

## Tests

Unit tests use Vitest in both packages and sit next to the module they cover
(`foo.ts` → `foo.test.ts`). They run with no database, network or OpenRouter
key: mock `lib/prisma.ts`, `axios` and `dns` where a module reaches them.
`backend/vitest.setup.ts` sets dummy values for the required environment
variables, since `config/env.ts` exits without them. The backend build excludes
tests from `dist/`; `npm test` type-checks them with `tsconfig.test.json`.
Frontend tests run in Node; add `// @vitest-environment jsdom` to a file that
needs the DOM. The amount math exists in both packages (`shopping-list.service.ts`
and `utils/amounts.ts`); both are tested against
`backend/src/services/__fixtures__/amount-sums.json`, so add a case there when
changing either.

- **New or substantially changed modules get unit tests** for the logic that
  can actually go wrong: parsing, mapping, validation, security checks,
  authorization decisions, edge cases. Skip what has nothing to break —
  re-exports, constants, thin route wiring, plain Prisma pass-throughs,
  presentational components.
- **A bug fix gets a regression test** that fails before the fix and passes
  after it, when the bug lives in logic a unit test can reach. Name the
  behaviour, not the ticket (`it('refuses to add a recipe the caller cannot see')`).
  A purely visual or layout fix needs none.
- **New site parsers** get a test against a trimmed, saved HTML fixture of a
  real page (`src/parsers/sites/__fixtures__/`), checking title, ingredient
  splitting, sections and steps.
- Never weaken a test from the security rules below (SSRF guard, CSRF,
  auth, AI gating) to make a change pass.
- Prefer a few tests that pin down real behaviour over many that restate the
  implementation; don't test private details through casts, export a small
  pure helper instead when it needs covering.

After changing an endpoint or a request/response schema, run
`cd backend && npm run openapi` and commit the regenerated
`docs/site/openapi.json`, which the docs site renders its API reference from.
The **API** workflow runs `npm run openapi:check` and fails on a stale copy.

## CI, image and releases

- **CI** (`ci.yml`) lints, builds and tests both packages, then calls
  `docker.yml`, which builds `backend/Dockerfile` for amd64 and arm64, each
  on a native runner (no QEMU), and joins them into one multi-platform image.
  The image is pushed to GHCR only after the checks pass: `:beta` and
  `:sha-<7>` from `master`, `:X.Y.Z :X.Y :X :latest` from a release tag.
  Pull requests and other branches only build it.
- **Path filters.** Every workflow runs only for the paths it checks. Inside
  CI, `scripts/ci-changes.sh` picks the jobs: backend, frontend and the image
  each run only when their files change (tests alone skip the image; the
  shared amount fixture runs both packages); releases and manual runs check
  everything. When a change moves files between these areas, update that
  script and its test (`scripts/ci-changes_test.sh`). The docs site builds
  only for `docs/site/**`, which includes the regenerated `openapi.json`, so
  an API change rebuilds it.
- **Release** (`release.yml`): push a `vX.Y.Z` tag on `master`; it runs CI
  and creates the GitHub Release with generated notes. `-rc.N` tags are
  pre-releases and move neither `:latest` nor `:X.Y` / `:X`.
- **Docker cleanup** deletes `sha-*`-only images after 7 days.
- The image tags are documented in `self-hosting/docker.mdx`; keep it in sync.

## Conventions

- TypeScript `strict` everywhere. Validate request bodies with `zod` in the
  controller; environment variables are parsed in `backend/src/config/env.ts`.
- Backend logging goes through the pino `logger` (`src/lib/logger.ts`) with
  structured fields — no `console.log`.
- Routes → controllers → services. Route files only wire middleware
  (`auth`, `role`, `ai-access`, rate limits) to controller functions.
- Comments explain *why*, in plain prose; match the existing tone.
- Commit subjects are short, imperative, sentence case, no prefix
  (`Add a recipe multiplier that also scales the shopping list`).

## Security rules (never weaken in a refactor)

- Every outbound fetch of a user-supplied URL goes through
  `utils/ssrf-guard.ts` (via `fetchPage` in `parser-dispatch.service.ts`) —
  no private addresses, with the configured timeout and size caps.
- State-changing requests pass `csrf.middleware.ts`; auth endpoints keep their
  rate limiters. The refresh token stays in an `httpOnly` cookie.
- Every AI endpoint requires a valid login **and** the per-user AI flag.
  Conversations are never stored server-side.
- Never log passwords, tokens, API keys or cookies.
- Shared recipe pages (`/shared/:token`) carry `noindex`, and an unknown token
  must preview exactly like the generic app.

## Keep the documentation up to date

**Update the documentation site in `docs/site/` in the same commit or PR when
a change gives users or operators something new to learn or do** — not for
every change. Bug fixes, polish and small UI touches (a spinner, a clearer
message, a layout tweak) need no docs edit unless they make an existing page
wrong. Don't add lines for things that need no documenting. Changes that do
warrant an update include:

- new or renamed pages, buttons, tabs or menu items that a guide refers to;
- capture behaviour and newly supported sites (`supported-sites.md`);
- REST API endpoints or their fields (regenerate `docs/site/openapi.json`; the
  guide is `guides/api.mdx`);
- environment variables, defaults, ports, Docker / Compose setup, reverse
  proxy requirements or operator commands;
- anything that makes an existing docs page inaccurate.

Pages are in `docs/site/src/content/docs/`; the sidebar is in
`docs/site/astro.config.mjs`. Environment variables are documented in
`self-hosting/configuration.md` and `.env.example`, and passed through in
`docker-compose.yml` — keep all three in sync. When a page shown in a
screenshot changes, retake the affected screenshots in `docs/site/src/assets/screenshots/`
(WebP). Keep `README.md` short: it links to the site rather than repeating it.

Check the site still builds (this also validates every internal link):

```sh
cd docs/site && npm ci && npm run build
```
