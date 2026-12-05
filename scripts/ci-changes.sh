#!/usr/bin/env bash
# Decide which of CI's jobs a change needs (ci.yml).
#
#   git diff --name-only A B | scripts/ci-changes.sh
#   scripts/ci-changes.sh --all
#
# Reads changed paths, one per line, and prints one line per job for
# $GITHUB_OUTPUT:
#
#   backend=true|false    lint, build and test backend/
#   frontend=true|false   lint, build and test frontend/
#   image=true|false      build (and, on the default branch, push) the image
#
# --all prints true for every job, for runs that must check everything: a
# release, a manual run, or a push whose previous commit is unknown.
#
# The rules, and the exceptions that cross a folder's boundary:
#
#   - the frontend's tests read the backend's amount fixture, so changing it
#     runs both packages.
#   - tests, fixtures and lint or test configuration are checked by their own
#     package's job but leave the image as it is: backend/tsconfig.json leaves
#     tests out of dist/, and the frontend's job runs the same build the image
#     does, so a test that breaks it fails there first.
#   - the Dockerfile, .dockerignore and docker.yml only change the image.
#   - ci.yml and this script change how everything is checked, so they run all.
#
# Paths outside these (docs/, misc/, scripts/ otherwise, the compose file)
# need none of CI's jobs; their own workflows check them.

set -euo pipefail

backend=false frontend=false image=false

if [[ ${1:-} == --all ]]; then
	backend=true frontend=true image=true
else
	while IFS= read -r path; do
		case $path in
		.github/workflows/ci.yml | scripts/ci-changes.sh)
			backend=true frontend=true image=true
			;;
		.github/workflows/docker.yml | .dockerignore | backend/Dockerfile)
			image=true
			;;
		backend/src/services/__fixtures__/amount-sums.json)
			backend=true frontend=true
			;;
		backend/*.test.ts | backend/*/__fixtures__/* | backend/vitest.* | backend/tsconfig.test.json | backend/eslint.config.js)
			backend=true
			;;
		backend/*)
			backend=true image=true
			;;
		frontend/*.test.ts | frontend/*.test.tsx | frontend/*/__fixtures__/* | frontend/vitest.* | frontend/eslint.config.js)
			frontend=true
			;;
		frontend/*)
			frontend=true image=true
			;;
		esac
	done
fi

echo "backend=$backend"
echo "frontend=$frontend"
echo "image=$image"
