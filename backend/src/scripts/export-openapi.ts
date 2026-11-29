import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/**
 * Writes the OpenAPI document to docs/site/openapi.json, the copy the
 * documentation site renders its API reference from.
 *
 * The server builds the document at runtime from the zod schemas that validate
 * each request, so the live /api/openapi.json can never drift from the code.
 * The docs site is built without a server, though, so it needs a file — and a
 * committed one, so that a change to the API shows up in review as a change to
 * the contract. `npm run openapi:check` fails when the file is stale; CI runs
 * it on every backend change.
 *
 *   npm run openapi         rewrite the file
 *   npm run openapi:check   exit 1 if the file differs from what the code says
 */

const OUTPUT = fileURLToPath(new URL('../../../docs/site/openapi.json', import.meta.url));

// The document reads a few settings (the rate limits, the public URL) from the
// environment, and importing it validates the whole environment. Pin every
// value the document uses, and fill the required ones with placeholders, so
// the published copy shows the defaults no matter whose shell runs this.
const pinned: Record<string, string> = {
  DATABASE_URL: 'postgresql://unused',
  JWT_SECRET: 'x'.repeat(32),
  ADMIN_USERNAME: 'unused',
  ADMIN_PASSWORD: 'unused-password',
  PUBLIC_BASE_URL: '',
};
for (const name of ['API_RATE_LIMIT_PER_MINUTE', 'AI_RATE_LIMIT_PER_MINUTE']) delete process.env[name];
Object.assign(process.env, pinned);

// Imported only after the environment is pinned: env.ts parses it on load.
const { openApiDocument } = await import('../openapi/document.js');

const published = {
  ...openApiDocument,
  // A deployment serves its own address; the reference shows a placeholder
  // that reads as one.
  servers: [{ url: 'https://recipes.example.com/api', description: 'Your RecipeVault server' }],
};

const text = JSON.stringify(published, null, 2) + '\n';

if (process.argv.includes('--check')) {
  const current = await readFile(OUTPUT, 'utf8').catch(() => '');
  if (current !== text) {
    process.stderr.write('docs/site/openapi.json is stale. Run `npm run openapi` in backend/ and commit the result.\n');
    process.exit(1);
  }
  process.stdout.write('docs/site/openapi.json is up to date.\n');
} else {
  await writeFile(OUTPUT, text);
  process.stdout.write('Wrote docs/site/openapi.json\n');
}
