import { parseMdmMessage } from './plist.js'
export interface ProfileIdentity {
  profileIdentifier: string
  profileUuid: string
}

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const payloadIdentifier = /^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9][a-z0-9_-]*)+$/i
const managedPayloadTypes = new Set(['com.apple.mdm', 'com.apple.declarations'])

function payloadIdentity(value: unknown): ProfileIdentity | null {
  if (
    value === null ||
    typeof value !== 'object' ||
    Object.getPrototypeOf(value) !== null
  )
    return null
  const {
    PayloadIdentifier: identifier,
    PayloadUUID: id,
    PayloadVersion: version,
  } = value as Record<string, unknown>
  return typeof identifier === 'string' &&
    identifier.length <= 512 &&
    payloadIdentifier.test(identifier) &&
    typeof id === 'string' &&
    uuid.test(id) &&
    version === 1
    ? { profileIdentifier: identifier, profileUuid: id.toLowerCase() }
    : null
}

export function parseConfigurationProfile(
  bytes: Uint8Array<ArrayBuffer>,
): ProfileIdentity | null {
  let profile: Record<string, unknown>
  try {
    profile = parseMdmMessage(bytes)
  } catch {
    return null
  }
  const identity = payloadIdentity(profile)
  const contents = profile.PayloadContent
  if (
    !identity ||
    profile.PayloadType !== 'Configuration' ||
    profile.EncryptedPayloadContent !== undefined ||
    (profile.PayloadScope !== undefined && profile.PayloadScope !== 'System') ||
    !Array.isArray(contents) ||
    contents.length === 0
  )
    return null

  const ids = new Set([identity.profileIdentifier])
  const uuids = new Set([identity.profileUuid])
  for (const payload of contents) {
    const nested = payloadIdentity(payload)
    if (
      !nested ||
      ids.has(nested.profileIdentifier) ||
      uuids.has(nested.profileUuid)
    )
      return null
    const type: unknown = payload.PayloadType
    if (
      typeof type !== 'string' ||
      type.length > 512 ||
      !payloadIdentifier.test(type) ||
      managedPayloadTypes.has(type.toLowerCase())
    )
      return null
    ids.add(nested.profileIdentifier)
    uuids.add(nested.profileUuid)
  }
  return identity
}
