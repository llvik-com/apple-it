# Apple IT

Server-side SDKs for Apple device management. Each language has one installable package, with separate modules for each service and protocol. TypeScript and Go share the [operation catalogs](spec/), [protocol identifiers](spec/types.json) and [test examples](spec/examples.json).

| SDK               | Install                                   | Example                                                             |
| ----------------- | ----------------------------------------- | ------------------------------------------------------------------- |
| [TypeScript](ts/) | `npm install @llvik/apple-it-ts`          | [npm](https://www.npmjs.com/package/@llvik/apple-it-ts)             |
| [Go](go/)         | `go get github.com/llvik-com/apple-it/go` | [Go reference](https://pkg.go.dev/github.com/llvik-com/apple-it/go) |

## Modules

| Module                                                                                                 | Scope                                                                                                                            | What your application supplies                                                          |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [business](https://developer.apple.com/documentation/applebusinessapi)                                 | 67 operations for organization devices, services, coverage, webhooks and audit events                                            | OAuth access token                                                                      |
| [ade](https://developer.apple.com/documentation/devicemanagement/device-assignment)                    | Session exchange and 15 operations for Automated Device Enrollment                                                               | Signed OAuth 1.0a header for GET /session or an existing ADE session                    |
| [mdm](https://developer.apple.com/documentation/devicemanagement/commands-and-queries)                 | Build command dictionaries, recognize check-ins and correlate command results                                                    | Device authentication, property list encoding and decoding, delivery and persistence    |
| [profiles](https://developer.apple.com/documentation/devicemanagement/profile-specific-payload-keys)   | Build unsigned configuration profiles and payloads                                                                               | Payload settings, identifiers, property list encoding and signing                       |
| [ddm](https://developer.apple.com/documentation/devicemanagement/devicemanagement-declarations)        | Create declarations, activations, status subscriptions, sync tokens and manifests, look up declarations and parse status reports | Authorized device scope, stable tokens, check-in endpoints and storage                  |
| [apns](https://developer.apple.com/documentation/devicemanagement/sending-mdm-commands-to-a-device)    | Send an MDM wake to production APNs                                                                                              | HTTP/2 transport with the corresponding client certificate, topic, token and push magic |
| [vpp](https://developer.apple.com/documentation/devicemanagement/app-book-and-subscription-management) | 22 Apps and Books v2 operations including assets, subscriptions, users and events                                                | Content token for the organizational unit                                               |

Use a separate client and credential scope per organization. Keep private keys and tokens server-side. Only pass a trusted transport that enforces the expected TLS identity and does not follow redirects. The SDKs do not issue credentials, store secrets or run a device management server.

The command, profile and declaration catalogs cover identifiers. Builders check their envelopes and leave payload-specific attributes, OS support and enrollment restrictions to your application. Consult the linked Apple documentation before sending commands. Some operations change device ownership or erase data. Authorize them individually.

## Upgrading from the Business clients

For TypeScript, change `@llvik/apple-business-ts` to `@llvik/apple-it-ts/business`. The original named exports also work at the package root. For Go, use `applebusiness "github.com/llvik-com/apple-it/go/business"` in place of the standalone Business import to preserve the original local package name.

## Development

Use Node.js 22.18+ or 24+, npm, and Go 1.22+. Generation works offline once development dependencies are installed.

```sh
npm ci --prefix ts --ignore-scripts
node scripts/generate.mjs
npm test --prefix ts
(cd go && go test ./... && go vet ./...)
git diff --exit-code
```

Tests use synthetic data and fake transports. The normal build requires no Apple credentials.

### Updating Apple definitions

1. Review Apple's changes and update `spec/business-sources.json` for new or removed Apple Business endpoints. Run `node scripts/refresh-business.mjs`. An optional first argument points to a cache of DocC JSON files.
2. Check out [apple/device-management](https://github.com/apple/device-management) at the revision in `spec/versions.json`, or update that revision after review. Run `node scripts/refresh-device.mjs /path/to/device-management`. An optional second argument specifies a Device Management DocC JSON cache.
3. Review changes to `spec/`. Check methods, path parameters, body requirements, supported platforms and permissions. Regenerate and run the tests above. Verify generated differences before committing.
4. To add another language, create a directory for it, keep its package metadata there, and generate from the reviewed JSON files. Reuse the examples in `spec/examples.json`.

### Releasing

Each language has independent versions. Set the TypeScript version in `ts/package.json` and its lockfile, and the Go version in `spec/versions.json`. Regenerate before tagging. TypeScript snapshots use `ts/vX.Y.Z` and npm publishes the reviewed tarball from `ts/`. Go modules require the subdirectory tag `go/vX.Y.Z`. Verify installation from a clean project after publishing.

## License

MIT. See [LICENSE](LICENSE) and the [Apple device management notice](LICENSE.apple-device-management.txt). This is an independent project, unaffiliated with Apple Inc.
