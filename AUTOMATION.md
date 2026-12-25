# Maintaining Apple IT

All release decisions are manual. Merging a change updates documentation and starts checks. Only an administrator pushing an explicit stable version tag starts publication. Never retarget an existing tag.

## Review Apple changes

At 08:00 Beijing time (00:00 UTC) daily, **Check Apple APIs** reads the public [Apple Device Management release branch](https://github.com/apple/device-management/tree/release) and Apple's DocC pages for Apple Business, Device Assignment and Apps and Books. No Apple account, certificate, customer data or long-lived repository token is used. The manual run defaults to preview and never creates a branch in that mode.

The read-only collection job refreshes the endpoint catalogs, parameter and response fingerprints, per-platform rules, and both language bindings. It ignores prose when comparing REST contracts. An upstream download failure stops collection. An extraction failure proposes a blocked draft containing a review marker. Resolve the extraction issue, regenerate and remove `spec/apple-review.json` before merging. Review new operation names, eligibility rules and removed features. The importer cannot infer all semantics in Apple's prose.

A separate job accepts a patch limited to generated paths. Each distinct patch gets one branch and one PR. Previously closed proposals stay closed. The job never approves, merges or creates release tags. GitHub may require a maintainer to click **Approve and run workflows** for a bot-created PR before the checks run. Inspect the diff first. The Actions summary includes a manual comparison link if PR creation fails.

## Checks

- **SDK checks** covers Node.js 20, 22, 24 and 26, Go 1.22 and stable, Linux, Windows, Workerd, generated files, API compatibility and cross-language target checks. The minimum Go toolchain runs on Linux.
- **macOS compatibility** is a manual check for Node.js 24 and stable Go on a Mac. Select **Actions → macOS compatibility → Run workflow** to test a branch. Pull requests and releases do not wait for a Mac runner. Protocol tests for all six device platforms remain in **SDK checks**.
- **Security checks** runs dependency audits, Go vulnerability checks and CodeQL for Actions, Go and TypeScript. PRs also receive dependency review. Dependabot proposes dependency upgrades weekly.
- **Public API compatibility** compares the last reachable stable tag for each language against the current build. It compares public subpaths, declaration types and values using TypeScript and compares Go module exports using apidiff. A flagged change requires human review and a compatible migration. No static check guarantees runtime compatibility.
- **SDK documentation** publishes the public [reference](https://llvik-com.github.io/apple-it/) on main. To preview it locally, run `npm ci --prefix ts`, `npm ci --prefix ci --ignore-scripts`, `npm run build --prefix ts` and `node ci/docs.mjs` from the repository root. Serve the resulting `site/` directory.

The SDK builds with the TypeScript compiler locked in `ts/`. Documentation and API comparison read its emitted declarations with the [TypeScript 6 compatibility API](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/) locked in `ci/`. This keeps the analysis tools independent of the SDK compiler version.

## Release

1. Update the chosen SDK version and lockfile, regenerate, and merge the reviewed PR. Wait for successful **CI** and **Security** push runs on the intended main commit.
2. Manually push `ts/vX.Y.Z` or `go/vX.Y.Z` at that commit. The two releases are independent. Git tags make Go modules discoverable immediately, even before GitHub creates the release. Double-check the commit and version **before** pushing.
3. The npm workflow publishes the verified archive with OIDC provenance. The Go workflow checks the public proxy ZIP against the tagged source and creates a GitHub Release with the CycloneDX SBOM. The release workflows create GitHub attestations and run clean registry installation checks with digest comparison. Go proxy or npm processing can take several minutes. Rerun a failed verification job after checking registry state. Do not republish a version.
4. A manual run of either publish workflow validates packaging only. **Public registry verification** can independently check the versions in the selected commit. No test tag or release is needed.
