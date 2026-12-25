import type { Plist } from './plist.js'
import { payloadTypes, type PayloadType } from './profiles-catalog.js'
export * from './profiles-catalog.js'
export interface Identity {
  identifier: string
  uuid: string
}
function metadata(id: Identity) {
  if (
    !id.identifier.trim() ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id.uuid)
  )
    throw new TypeError('Invalid profile identity')
  return {
    PayloadIdentifier: id.identifier,
    PayloadUUID: id.uuid,
    PayloadVersion: 1,
  }
}
export function payload<T extends Record<string, unknown>>(
  type: PayloadType,
  id: Identity,
  settings: T,
) {
  if (!payloadTypes.includes(type)) throw new TypeError('Unknown payload type')
  return { ...settings, ...metadata(id), PayloadType: type }
}
export type Payload = ReturnType<typeof payload>
/** Construct an unsigned configuration profile for a plist encoder. */
export function profile<
  T extends Payload,
  S extends Record<string, unknown> = Record<string, never>,
>(id: Identity, content: readonly T[], settings: S = {} as S) {
  if (!content.length || 'EncryptedPayloadContent' in settings)
    throw new TypeError('Empty profile')
  const ids = new Set([id.identifier]),
    uuids = new Set([id.uuid.toLowerCase()])
  for (const item of content) {
    const uuid = item.PayloadUUID.toLowerCase()
    if (
      !payloadTypes.includes(item.PayloadType) ||
      ids.has(item.PayloadIdentifier) ||
      uuids.has(uuid)
    )
      throw new TypeError('Invalid or duplicate payload')
    ids.add(item.PayloadIdentifier)
    uuids.add(uuid)
  }
  return {
    ...settings,
    ...metadata(id),
    PayloadType: 'Configuration',
    PayloadContent: [...content],
  }
}

function secureURL(input: string) {
  const url = new URL(input)
  return url.protocol === 'https:' && !url.username && !url.password
}
type Settings = Record<string, Plist>
/** Standard macOS device-channel payload with a linked identity. */
export function mdmPayload(
  id: Identity,
  options: {
    name: string
    identityUUID: string
    checkInURL: string
    serverURL: string
    topic: string
    accessRights: number
    capabilities?: string[]
  },
) {
  const { name, identityUUID, checkInURL, serverURL, topic, accessRights } =
    options
  if (
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(identityUUID) ||
    !Number.isSafeInteger(accessRights) ||
    accessRights < 0 ||
    !topic ||
    ![serverURL, checkInURL].every((url) => secureURL(url))
  )
    throw new TypeError('Invalid MDM options')
  return payload('com.apple.mdm', id, {
    PayloadDisplayName: name,
    IdentityCertificateUUID: identityUUID,
    CheckInURL: checkInURL,
    ServerURL: serverURL,
    Topic: topic,
    AccessRights: accessRights,
    SignMessage: true,
    CheckOutWhenRemoved: true,
    UseDevelopmentAPNS: false,
    ServerCapabilities: options.capabilities ?? [
      'com.apple.mdm.per-user-connections',
      'com.apple.mdm.bootstraptoken',
    ],
  })
}
export function acmePayload(
  id: Identity,
  options: {
    name: string
    directoryURL: string
    clientIdentifier: string
    commonName: string
  },
) {
  if (!secureURL(options.directoryURL) || !options.clientIdentifier)
    throw new TypeError('Invalid ACME options')
  return payload('com.apple.security.acme', id, {
    PayloadDisplayName: options.name,
    DirectoryURL: options.directoryURL,
    ClientIdentifier: options.clientIdentifier,
    KeyType: 'ECSECPrimeRandom',
    KeySize: 384,
    HardwareBound: true,
    Attest: true,
    KeyIsExtractable: false,
    AllowAllAppsAccess: false,
    Subject: [[['CN', options.commonName]]],
    UsageFlags: 1,
    ExtendedKeyUsage: ['1.3.6.1.5.5.7.3.2'],
  })
}
export function scepPayload(
  id: Identity,
  options: { name: string; url: string; challenge: string; commonName: string },
) {
  if (!secureURL(options.url) || !options.challenge)
    throw new TypeError('Invalid SCEP options')
  return payload('com.apple.security.scep', id, {
    PayloadDisplayName: options.name,
    PayloadContent: {
      URL: options.url,
      Challenge: options.challenge,
      Subject: [[['CN', options.commonName]]],
      'Key Type': 'RSA',
      Keysize: 2048,
      'Key Usage': 5,
      KeyIsExtractable: false,
      AllowAllAppsAccess: false,
    },
  })
}
/** The caller provides CMS-encrypted payload bytes, never encryption keys. */
export function encryptedProfile(
  id: Identity,
  content: Uint8Array,
  settings: Settings = {},
) {
  if (!content.length || 'PayloadContent' in settings)
    throw new TypeError('Invalid encrypted profile')
  return {
    ...settings,
    ...metadata(id),
    PayloadType: 'Configuration',
    EncryptedPayloadContent: content,
  }
}

export {
  parseConfigurationProfile,
  type ProfileIdentity,
} from './profile-import.js'
