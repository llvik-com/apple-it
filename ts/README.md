# Apple IT for TypeScript

One server-side SDK for Apple Business, Automated Device Enrollment, MDM, profiles, declarative device management, APNs and Apps and Books. ES modules with TypeScript declarations and no runtime dependencies. Requires a Fetch-compatible runtime.

## Install

```sh
npm install @llvik/apple-it-ts@1.0.0
```

## Device management

Import individual subpaths or use the namespaces at the package root.

```ts
import { ade, mdm, ddm, vpp } from '@llvik/apple-it-ts'

export async function account(oauthHeader: string) {
  const token = await ade.session(oauthHeader)
  return ade.client(token)('getAccount', {})
}

export function assets(sToken: string) {
  return vpp.client(sToken)('getAssets', { query: { productType: 'App' } })
}

const query = mdm.command('inventory-1', 'DeviceInformation', {
  Queries: ['SerialNumber', 'OSVersion'],
})
const sub = ddm.statusSubscription('os', 's1', [
  'device.operating-system.version',
])
const activation = ddm.activation('activate', 'a1', ['os'])
const items = ddm.manifest('revision', [sub, activation])
```

Use `profiles.payload` and `profiles.profile` to create an unsigned profile. Use a property list codec to encode profiles and commands and decode device messages. Change the server token when a declaration changes, and the manifest token when its contents change. Authenticate and authorize the device before returning declarations.

```ts
import { wake, type Transport } from '@llvik/apple-it-ts/apns'

export function notify(
  transport: Transport,
  deviceToken: string,
  topic: string,
  pushMagic: string,
) {
  return wake({ deviceToken, topic, pushMagic }, transport)
}
```

Supply a trusted HTTP/2 Fetch-compatible transport bound to the organization's MDM certificate. A plain Fetch call without that identity cannot authenticate an MDM push. Keep transports isolated by organization. See the [module guide](https://github.com/llvik-com/apple-it#modules) for supported operations and credential requirements.

## Apple Business API

### List devices

Use this client in a server environment with the Fetch API, such as Node.js 20+ or Cloudflare Workers. Supply a short-lived [Apple Business access token](https://developer.apple.com/documentation/apple-school-and-business-manager-api/implementing-oauth-for-the-apple-school-manager-and-apple-business-api) from your application's OAuth flow. Keep tokens and signing keys on the server.

```ts
import { appleBusiness, AppleError } from '@llvik/apple-it-ts'

export async function listDevices(token: string, cursor?: string) {
  const request = appleBusiness(token)
  const query: Record<string, string> = { limit: '50' }
  if (cursor) query.cursor = cursor
  try {
    const page = await request('listDevices', { query })
    return { devices: page.data, next: page.meta?.paging?.nextCursor }
  } catch (error) {
    if (error instanceof AppleError && error.status === 403) {
      throw new Error('Check the Apple Business API account permissions')
    }
    throw error
  }
}
```

### Get one device

```ts
import { appleBusiness, operations } from '@llvik/apple-it-ts'

export async function deviceInfo(token: string, serial: string) {
  const request = appleBusiness(token)
  return request('getDevice', { id: serial })
}

console.log(Object.keys(operations))
```

The exported `operations` catalog gives the method, path template and body requirement for each operation. The request options accept `id` for path parameters, `query` for string-valued query parameters and `body` for Apple JSON requests. Provide the complete JSON object, including the top-level `data` member where required. Consult Apple for required attributes and permissions. Responses use the Apple resource structure. An empty HTTP 204 response returns `{ data: null }`.

Requests target `api-business.apple.com`, reject redirects and limit responses to 2 MiB. The default timeout is 10 seconds. Pass a custom `signal` to control cancellation or inject a Fetch implementation as the second argument to `appleBusiness`. Transport and parsing errors can propagate. The client does not retry mutations or follow pagination URLs.

This project is independent of Apple Inc.
