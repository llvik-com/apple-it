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
export function payload(
  type: PayloadType,
  id: Identity,
  settings: Record<string, unknown>,
) {
  if (!payloadTypes.includes(type)) throw new TypeError('Unknown payload type')
  return { ...settings, ...metadata(id), PayloadType: type }
}
export type Payload = ReturnType<typeof payload>
/** Construct an unsigned configuration profile for a plist encoder. */
export function profile(
  id: Identity,
  content: readonly Payload[],
  settings: Record<string, unknown> = {},
) {
  if (!content.length) throw new TypeError('Empty profile')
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
