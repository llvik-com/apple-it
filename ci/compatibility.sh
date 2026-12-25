#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# Compare against the latest stable tag, never a PR's own tag.
base() {
  git tag --merged HEAD --list "$1/v*" --sort=-version:refname |
    grep -E "^$1/v[0-9]+\.[0-9]+\.[0-9]+$" |
    awk -v exclude="${GITHUB_REF_NAME:-}" '$0!=exclude && !found {print;found=1}'
}
ts=$(base ts)
go=$(base go)
test -n "$ts" && test -n "$go"
echo "Comparing with $ts and $go"
git archive "$ts" ts | tar -xf - -C "$tmp"
git archive "$go" go | tar -xf - -C "$tmp"
ln -s "$PWD/ts/node_modules" "$tmp/ts/node_modules"
ts/node_modules/.bin/tsc -p "$tmp/ts/tsconfig.json"
node ci/compare-ts.mjs "$tmp/ts"
(cd "$tmp/go" && apidiff -m -w "$tmp/old" github.com/llvik-com/apple-it/go)
(cd go && apidiff -m -w "$tmp/new" github.com/llvik-com/apple-it/go)
apidiff -m -incompatible "$tmp/old" "$tmp/new" | tee "$tmp/issues"
test ! -s "$tmp/issues"
