#!/usr/bin/env bash
set -euo pipefail
case "$1" in
  ts) version=$(node -p "require('./ts/package.json').version") ;;
  go) version=$(node -p "require('./spec/versions.json').go")
      grep -Fx "const Version = \"$version\"" go/version.go ;;
  *) exit 1 ;;
esac
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
if [[ "$GITHUB_EVENT_NAME" == push ]]; then
  [[ "$GITHUB_REF" == "refs/tags/$1/v$version" ]]
  git merge-base --is-ancestor HEAD origin/main
  # The tagged commit must have passed the push checks on main.
  for workflow in ci.yml security.yml; do
    gh api "repos/$GITHUB_REPOSITORY/actions/workflows/$workflow/runs?event=push&branch=main&head_sha=$GITHUB_SHA&per_page=10" \
      --jq '.workflow_runs[0].conclusion' | grep -Fx success
  done
fi
