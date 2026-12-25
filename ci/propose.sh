#!/usr/bin/env bash
set -euo pipefail
patch="$RUNNER_TEMP/review/changes.patch"
[[ "$DIGEST" =~ ^[0-9a-f]{20}$ ]]
test "$DIGEST" = "$(sha256sum "$patch" | cut -c1-20)"
branch="automation/apple-$DIGEST"
previous=$(gh pr list --state all --head "$branch" --base main --json url -q '.[0].url // empty')
if [[ -n "$previous" ]]; then
  echo "Already proposed at $previous" >> "$GITHUB_STEP_SUMMARY"
  exit 0
fi
git apply --index --whitespace=nowarn "$patch"
# Only generated files can enter the proposed branch. No new workflow or script.
while read -r -d '' path; do
  case "$path" in
    LICENSE.apple-device-management.txt|go/LICENSE.apple-device-management.txt|ts/LICENSE.apple-device-management.txt|\
    spec/business.json|spec/business-sources.json|spec/business-contracts.json|spec/device-contracts.json|spec/ade.json|spec/vpp.json|spec/platform.json|spec/types.json|spec/versions.json|spec/apple-review.json|\
    go/ade/operations.go|go/vpp/operations.go|go/business/operations.go|go/platform/catalog.json|go/platform/types.go|go/mdm/catalog.go|go/profiles/catalog.go|go/ddm/catalog.go|\
    ts/operations.ts|ts/ade-operations.ts|ts/vpp-operations.ts|ts/mdm-catalog.ts|ts/ddm-catalog.ts|ts/profiles-catalog.ts|ts/platform-data.ts|ts/platform-types.ts) ;;
    *) echo 'Unexpected path in generated diff' >&2; exit 1 ;;
  esac
done < <(git diff --cached --name-only -z)
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit -m "Update Apple API definitions ($DIGEST)"
if git ls-remote --exit-code --heads origin "refs/heads/$branch" >/dev/null; then
  git fetch origin "refs/heads/$branch"
  test "$(git rev-parse 'HEAD^{tree}')" = "$(git rev-parse 'FETCH_HEAD^{tree}')"
else
  git push origin "HEAD:refs/heads/$branch"
fi
echo "[Review branch]($GITHUB_SERVER_URL/$GITHUB_REPOSITORY/compare/main...$branch?expand=1)" >> "$GITHUB_STEP_SUMMARY"
flags=()
if [[ "$DRAFT" == true ]];then flags+=(--draft);fi
gh pr create --base main --head "$branch" --title "Review Apple API updates ($DIGEST)" \
  --body-file "$RUNNER_TEMP/review/summary.md" "${flags[@]}" >> "$GITHUB_STEP_SUMMARY"
