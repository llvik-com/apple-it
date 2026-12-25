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
  const body = subscriptionsBody(identifier, names)
  return declaration(body.Type, identifier, serverToken, body.Payload)
}
export function activation(
  identifier: string,
  serverToken: string,
  configurations: readonly string[],
) {
  if (!configurations.length || configurations.some((id) => !id.trim()))
    throw new TypeError('Invalid configuration references')
  const body = activationBody(identifier, configurations)
  return declaration(body.Type, identifier, serverToken, body.Payload)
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
export function descriptors(items: readonly Declaration[]) {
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
  return Declarations
}
export function manifest(token: string, items: readonly Declaration[]) {
  if (!token.trim()) throw new TypeError('Empty declarations token')
  return { DeclarationsToken: token, Declarations: descriptors(items) }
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
  FullReport?: boolean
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
    !r.Errors.every(object) ||
    (r.FullReport !== undefined && typeof r.FullReport !== 'boolean')
  )
    throw new TypeError('Invalid status report')
  return r
}

export function isDeclarationEndpoint(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^declaration\/(activation|asset|configuration|management)\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,254}$/.test(
      value,
    )
  )
}

// These bodies can be fingerprinted before the service attaches its server token.
export interface Body {
  Type: DeclarationType
  Identifier: string
  Payload: Dictionary
}
export function activationBody(
  Identifier: string,
  ids: readonly string[],
): Body {
  return {
    Type: 'com.apple.activation.simple',
    Identifier,
    Payload: { StandardConfigurations: [...ids] },
  }
}
export function subscriptionsBody(
  Identifier: string,
  names: readonly string[],
): Body {
  return {
    Type: 'com.apple.configuration.management.status-subscriptions',
    Identifier,
    Payload: { StatusItems: names.map((Name) => ({ Name })) },
  }
}
export function packageBody(
  Identifier: string,
  ManifestURL: string,
  Install: 'Required' | 'Optional' = 'Required',
): Body {
  return {
    Type: 'com.apple.configuration.package',
    Identifier,
    Payload: { ManifestURL, InstallBehavior: { Install } },
  }
}
export function softwareUpdateBody(
  Identifier: string,
  TargetOSVersion: string,
  TargetBuildVersion: string,
  TargetLocalDateTime: string,
): Body {
  return {
    Type: 'com.apple.configuration.softwareupdate.enforcement.specific',
    Identifier,
    Payload: { TargetOSVersion, TargetBuildVersion, TargetLocalDateTime },
  }
}
