import {
  declarationTypes,
  statusItems,
  type DeclarationType,
  type StatusItem,
} from './ddm-catalog.js'
export * from './ddm-catalog.js'
type Dictionary = Record<string, unknown>
export interface Declaration {
  Type: DeclarationType
  Identifier: string
  ServerToken: string
  Payload: Dictionary
}
export function declaration(
  type: DeclarationType,
  identifier: string,
  serverToken: string,
  payload: Dictionary,
): Declaration {
  if (
    !declarationTypes.includes(type) ||
    !identifier.trim() ||
    identifier.includes('/') ||
    !serverToken.trim() ||
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  )
    throw new TypeError('Invalid declaration')
  return {
    Type: type,
    Identifier: identifier,
    ServerToken: serverToken,
    Payload: payload,
  }
}
export function statusSubscription(
  identifier: string,
  serverToken: string,
  names: readonly StatusItem[],
) {
  if (!names.length || names.some((name) => !statusItems.includes(name)))
    throw new TypeError('Invalid status items')
  return declaration(
    'com.apple.configuration.management.status-subscriptions',
    identifier,
    serverToken,
    { StatusItems: names.map((Name) => ({ Name })) },
  )
}
export function activation(
  identifier: string,
  serverToken: string,
  configurations: readonly string[],
) {
  if (!configurations.length || configurations.some((id) => !id.trim()))
    throw new TypeError('Invalid configuration references')
  return declaration('com.apple.activation.simple', identifier, serverToken, {
    StandardConfigurations: [...configurations],
  })
}
export function tokens(token: string, timestamp: Date) {
  if (!token.trim()) throw new TypeError('Empty declarations token')
  return {
    SyncTokens: {
      DeclarationsToken: token,
      Timestamp: timestamp.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    },
  }
}
type Item = Pick<Declaration, 'Identifier' | 'ServerToken'>
const groups = {
  activation: 'Activations',
  asset: 'Assets',
  configuration: 'Configurations',
  management: 'Management',
} as const
export function manifest(token: string, items: readonly Declaration[]) {
  if (!token.trim()) throw new TypeError('Empty declarations token')
  const Declarations: Record<(typeof groups)[keyof typeof groups], Item[]> = {
    Activations: [],
    Assets: [],
    Configurations: [],
    Management: [],
  }
  const seen = new Set<string>()
  for (const { Type, Identifier, ServerToken, Payload } of items) {
    declaration(Type, Identifier, ServerToken, Payload)
    if (seen.has(Identifier)) throw new TypeError('Duplicate declaration')
    seen.add(Identifier)
    const group = groups[Type.split('.')[2] as keyof typeof groups]
    Declarations[group].push({ Identifier, ServerToken })
  }
  return { DeclarationsToken: token, Declarations }
}
/** Use the full endpoint and only this device's authorized declaration set. */
export function lookup(endpoint: string, items: readonly Declaration[]) {
  return items.find(
    (d) =>
      endpoint === 'declaration/' + d.Type.split('.')[2] + '/' + d.Identifier,
  )
}
export interface StatusReport {
  StatusItems: Dictionary
  Errors: Dictionary[]
}
/** Decode the plist Data bytes of a status check-in. */
export function statusReport(data: Uint8Array): StatusReport {
  if (data.length > 8 * 1024 * 1024)
    throw new TypeError('Status report too large')
  const r = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data))
  const object = (x: unknown) =>
    x !== null && typeof x === 'object' && !Array.isArray(x)
  if (
    !r ||
    !object(r.StatusItems) ||
    !Array.isArray(r.Errors) ||
    !r.Errors.every(object)
  )
    throw new TypeError('Invalid status report')
  return r
}
