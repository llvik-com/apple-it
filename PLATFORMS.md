# Apple device platforms

The TypeScript `@llvik/apple-it-ts/platform` and Go `github.com/llvik-com/apple-it/go/platform` modules use the same Apple schemas and [enrollment table](spec/enrollment.json). Both run locally. Your server authenticates the device and supplies its observed state and actual MDM rights.

## Enrollment

| Platform | Device           | Automated            | Profile-based | Account-driven device | Account-driven user |
| -------- | ---------------- | -------------------- | ------------- | --------------------- | ------------------- |
| iOS      | iPhone           | 13                   | 4             | 17                    | 15                  |
| iPadOS   | iPad             | 13.1                 | 13.1          | 17                    | 15                  |
| macOS    | Mac              | 10.14.4              | 10.7          | 14                    | 14                  |
| tvOS     | Apple TV         | 13                   | 9             | —                     | —                   |
| watchOS  | Apple Watch      | 10 via paired iPhone | —             | —                     | —                   |
| visionOS | Apple Vision Pro | 2                    | —             | 1.1                   | 1.1                 |

These are minimum versions for the [enrollment methods Apple lists](https://support.apple.com/guide/deployment/enrollment-methods-for-apple-devices-dep08f54fcf6/web). Each operation can require a later OS. Use numeric versions such as `17`, `17.2` or `17.2.1`.

- `automated` requires confirmed supervision. A Mac enrolled through a device method from macOS 11 also requires supervision. A profile installation on an iPhone can be supervised or unsupervised. Supply the actual state.
- For Shared iPad, set `sharedIPad` and use automated enrollment. Select `channel` for the request. The user channel is available on macOS and Shared iPad. The default is the device channel.
- For [Apple Watch](https://support.apple.com/guide/deployment/dep04f0c5414/web), deliver `com.apple.configuration.watch.enrollment` to a supervised, managed iPhone running iOS 17 or later. Set `EnrollmentProfileURL` to the HTTPS profile URL. On the watch target, supply `pairedIPhone` with its version, managed and supervised flags. The SDK uses Apple's automated enrollment category for this pairing flow. Do not assign the watch as an independent ADE device.
- `accountDevice` and `accountUser` require an assigned Managed Apple Account in the MDM payload. The user enrollment policy applies even if a caller supplies a broad access mask.
- Use the granted [AccessRights](https://developer.apple.com/documentation/devicemanagement/mdm) mask. An absent mask grants no bits. Explicit grants must contain both inspection prerequisites where applicable. Check `userApproved` for user-approved MDM on a Mac outside automated enrollment.

## API

| TypeScript                           | Go                                   | Purpose                                                                                                                                              |
| ------------------------------------ | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `identify(...hints)`                 | `Identify(hints...)`                 | Match ADE family, OS or product identifiers. Unknown or conflicting hints return `undefined` or an empty OS. An iPad product can refine an iOS hint. |
| `enrollmentOptions(os)`              | `EnrollmentOptions(os)`              | Minimum versions by method                                                                                                                           |
| `checkEnrollment(target)`            | `CheckEnrollment(target)`            | Verify method, version, pairing, supervision, channel and access mask                                                                                |
| `lookup(os, kind, id)`               | `Lookup(os, kind, id)`               | Return a copy of the rule with availability, restrictions, rights, deprecation and removal                                                           |
| `fields(os, kind, id)`               | `Fields(os, kind, id)`               | Inspect top-level keys, types, required flags, ranges and field-specific rules                                                                       |
| `check(target, kind, id)`            | `Check(target, kind, id)`            | Check the capability before selecting a feature                                                                                                      |
| `validate(target, kind, id, fields)` | `Validate(target, kind, id, fields)` | Check the actual fields, including individual queries, settings and status subscriptions                                                             |
| `command`, `payload`, `declaration`  | `Command`, `Payload`, `Declaration`  | Validate and build the envelope in one call                                                                                                          |

The kinds are `command`, `checkIn`, `payload`, `declaration`, `status`, `query` and `setting`. A successful check returns `ok` or `platform.OK`. Errors include `unsupported`, `version`, `removed`, `enrollment`, `supervision`, `channel`, `accessRights`, `requiredField` and `invalidField`. Builders throw a TypeError or return an error. Read the [TypeScript](ts/README.md) and [Go](go/README.md) examples.

Always pass the full field dictionary to a checked builder before delivery. For example, `DeviceInformation` is available on all six platforms, while `OSVersion` requires bit 16 and `WiFiMAC` requires bit 32 in device enrollment. A check of the command name alone cannot verify these queries.

## Scope and sources

The [Apple Device Management schema](https://github.com/apple/device-management) revision is pinned in [versions.json](spec/versions.json). The importer expands iOS rules into iPhone and iPadOS rules, merges per-field overrides, and keeps Shared iPad channels separate. A deprecated operation remains selectable until its removal version. Per-platform payload types describe the union of identifiers across supported versions. Runtime validation narrows that set for the target.

Validation covers the published top-level schema, the nested query, setting and subscription identifiers, and selected enrollment requirements. Other nested dictionaries, prose-only conditions, hardware eligibility, certificate validation, availability of a particular service and the device's current state still need application checks. The SDK does not perform enrollment or send a command during validation. Existing `mdm`, `profiles` and `ddm` builders keep their original low-level behavior.

Tests use synthetic device targets and compare both languages offline. Real-device acceptance still requires an enrolled device, an appropriate enrollment profile and a working management service.
