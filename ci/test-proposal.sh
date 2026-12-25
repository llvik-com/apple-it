#!/usr/bin/env bash
# Exercise patch validation and deduplication against an isolated, local bare repository.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/review" "$tmp/runner/ci" "$tmp/runner/spec"
cp ci/propose.sh "$tmp/runner/ci/propose.sh"
cat >"$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
set -eu
case "$1 $2" in
  'pr list') if [[ -e "$RUNNER_TEMP/created" ]]; then echo 'local/pr/1'; fi ;;
  'pr create') echo "$*" >> "$RUNNER_TEMP/created"; echo 'local/pr/1' ;;
  *) exit 1 ;;
esac
STUB
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" RUNNER_TEMP="$tmp" GITHUB_STEP_SUMMARY="$tmp/summary"
export GITHUB_SERVER_URL=local GITHUB_REPOSITORY=example/sdk DRAFT=false
cd "$tmp/runner"
git init -q -b main
git init -q --bare -b main "$tmp/remote.git"
git remote add origin "$tmp/remote.git"
echo '{}' >spec/business.json
git add ci/propose.sh spec/business.json
git -c user.email=fixture@example.org -c user.name=fixture commit -qm baseline
echo '{"new":true}' >spec/business.json
git diff --binary --full-index >"$tmp/review/changes.patch"
git restore spec/business.json
DIGEST=$(sha256sum "$tmp/review/changes.patch" | cut -c1-20)
export DIGEST
bash ci/propose.sh
bash ci/propose.sh
test "$(wc -l <"$tmp/created" | tr -d ' ')" = 1
grep -q -- '--base main --head automation/apple-' "$tmp/created"
echo '# untrusted edit' >>ci/propose.sh
git diff --binary --full-index >"$tmp/review/changes.patch"
git restore ci/propose.sh
DIGEST=$(sha256sum "$tmp/review/changes.patch" | cut -c1-20)
mv "$tmp/created" "$tmp/first"
if bash ci/propose.sh 2>"$tmp/unexpected"; then exit 1; fi
grep -q 'Unexpected path' "$tmp/unexpected"
test ! -e "$tmp/created"
