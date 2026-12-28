#!/bin/sh
# Build every project into dist/<folder>/, next to the front page.
set -eu
cd "$(dirname "$0")/.."
rm -rf dist
cp -R site dist
for manifest in */package.json; do
  project=${manifest%/package.json}
  echo "== $project"
  (cd "$project" && pnpm install --frozen-lockfile && pnpm build)
  cp -R "$project/dist" "dist/$project"
done
