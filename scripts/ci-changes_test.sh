#!/usr/bin/env bash
# Tests for scripts/ci-changes.sh.
#
#   scripts/ci-changes_test.sh

set -euo pipefail

script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/ci-changes.sh"

failures=0

# expect "<backend> <frontend> <image>" <changed path>...
expect() {
	local want=$1
	shift
	local got
	got=$(printf '%s\n' "$@" | "$script" | cut -d= -f2 | paste -sd' ')
	if [[ $got != "$want" ]]; then
		echo "FAIL [$*]: want '$want', got '$got'" >&2
		failures=$((failures + 1))
	fi
}

# backend frontend image
expect "true false true" backend/src/app.ts
expect "true false true" backend/prisma/schema.prisma
expect "true false true" backend/package-lock.json
expect "false true true" frontend/src/App.tsx
expect "false true true" frontend/public/manifest.webmanifest
expect "true true true" backend/src/app.ts frontend/src/App.tsx

# Tests and their configuration run their package, not the image build.
expect "true false false" backend/src/parsers/sites/foo.test.ts
expect "true false false" backend/src/parsers/sites/__fixtures__/foo.html
expect "true false false" backend/vitest.setup.ts
expect "true false false" backend/tsconfig.test.json
expect "true false false" backend/eslint.config.js
expect "false true false" frontend/src/utils/amounts.test.ts
expect "false true false" frontend/vitest.config.ts

# The frontend's tests read the backend's amount fixture.
expect "true true false" backend/src/services/__fixtures__/amount-sums.json

# Image-only files.
expect "false false true" backend/Dockerfile
expect "false false true" .dockerignore
expect "false false true" .github/workflows/docker.yml

# CI's own definition runs everything.
expect "true true true" .github/workflows/ci.yml
expect "true true true" scripts/ci-changes.sh

# Nothing of CI's for the docs, other tooling or the compose file.
expect "false false false" docs/site/src/content/docs/index.mdx
expect "false false false" docs/site/openapi.json
expect "false false false" README.md
expect "false false false" docker-compose.yml
expect "false false false" scripts/ghcr-cleanup.sh
expect "false false false" .github/workflows/docs.yml
expect "false false false"

# --all runs everything, whatever is on stdin.
got=$("$script" --all </dev/null | paste -sd' ')
if [[ $got != "backend=true frontend=true image=true" ]]; then
	echo "FAIL --all: got '$got'" >&2
	failures=$((failures + 1))
fi

if ((failures)); then
	echo "$failures failure(s)" >&2
	exit 1
fi
echo "ok"
