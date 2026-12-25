/** Platform-aware, opt-in MDM checks. No credentials or device state are stored. */
import { source } from './platform-data.js'
import type { OS, PayloadFor } from './platform-types.js'
import * as mdm from './mdm.js'
import * as profiles from './profiles.js'
import * as ddm from './ddm.js'
export * from './platform-types.js'

export type Enrollment =
  | 'automated'
  | 'profile'
  | 'accountDevice'
  | 'accountUser'
export type Channel = 'device' | 'user'
export type Kind =
  | 'command'
  | 'checkIn'
  | 'payload'
  | 'declaration'
  | 'status'
  | 'query'
  | 'setting'
export type Code =
  | 'ok'
  | 'platform'
  | 'version'
  | 'enrollment'
  | 'supervision'
  | 'pairing'
  | 'sharedIPad'
  | 'channel'
  | 'unsupported'
  | 'removed'
  | 'userApproval'
  | 'accessRights'
  | 'unknownField'
  | 'invalidField'
  | 'requiredField'
export interface Target<P extends OS = OS> {
  platform: P
  version: string
  enrollment: Enrollment
  supervised?: boolean
  userApproved?: boolean
  sharedIPad?: boolean
  channel?: Channel
  /** Granted MDM AccessRights. When omitted no rights are assumed. */
  accessRights?: number
  /** Required for watchOS. Use the authenticated companion's state. */
  pairedIPhone?: { version: string; supervised: boolean; managed: boolean }
}
export interface Rule {
  minimum: string
  deprecated?: string
  removed?: string
  supervised?: boolean
  automated?: boolean
  userApproved?: boolean
  userEnrollment?: 'allowed' | 'forbidden' | 'ignored' | 'required'
  sharedOnly?: boolean
  sharedChannels?: Channel[]
  channels: Channel[]
  enrollments?: string[]
  accessRights?: number
  multiple?: boolean
  manualInstall?: boolean
}
export interface Field {
  type:
    | 'string'
    | 'boolean'
    | 'integer'
    | 'real'
    | 'date'
    | 'data'
    | 'array'
    | 'dictionary'
    | 'any'
  required?: boolean
  values?: (string | number)[]
  min?: number
  max?: number
}
type Dictionary = Record<string, unknown>
type Overrides = Partial<Record<OS, number>>
type Spec = {
  platforms: Overrides
  fields: Record<string, Field & { platforms?: Overrides }>
}
interface Catalog {
  products: Record<OS, string>
  rules: (Rule | null)[]
  enrollment: Record<OS, Partial<Record<Enrollment, string>>>
  catalog: Record<Kind, Record<string, Spec>>
}
let parsed: Catalog | undefined
function data(): Catalog {
  return (parsed ??= JSON.parse(source))
}
function own<T>(
  map: Record<string, T> | undefined,
  key: string,
): T | undefined {
  return map && typeof key === 'string' && Object.hasOwn(map, key)
    ? map[key]
    : undefined
}
function entry(kind: Kind, id: string) {
  return own(own(data().catalog, kind), id)
}
function resolve(os: OS, s?: Spec, key?: string): Rule | undefined {
  if (!s) return
  const override = key === undefined ? undefined : own(s.fields, key)
  if (key !== undefined && !override) return
  const index = own(override?.platforms, os) ?? own(s.platforms, os)
  if (index) return data().rules[index] ?? undefined
}
/** Metadata is a copy. Deprecated operations remain available up to removal. */
export function lookup(os: OS, kind: Kind, id: string): Rule | undefined {
  const rule = resolve(os, entry(kind, id))
  return rule && structuredClone(rule)
}
export function fields(
  os: OS,
  kind: Kind,
  id: string,
): Record<string, Field & { rule: Rule }> {
  const result: Record<string, Field & { rule: Rule }> = {}
  const item = entry(kind, id)
  if (item)
    for (const [name, { platforms, ...field }] of Object.entries(item.fields)) {
      const rule = resolve(os, item, name)
      if (rule) result[name] = { ...field, rule }
    }
  return structuredClone(result)
}
export function enrollmentOptions(os: OS): Partial<Record<Enrollment, string>> {
  return { ...own(data().enrollment, os) }
}
let productPatterns: [OS, RegExp][] | undefined
/** Match an OS name, ADE family or product identifier. Reject conflicting hints. */
export function identify(...hints: string[]): OS | undefined {
  const patterns = (productPatterns ??= (
    Object.keys(data().products) as OS[]
  ).map((os) => [os, new RegExp(data().products[os])]))
  let result: OS | undefined
  let reportedIOS = false
  for (const hint of hints) {
    if (typeof hint !== 'string' || !/^[A-Za-z0-9, ._-]+$/.test(hint)) return
    const h = hint.toLowerCase().replace(/[ _-]/g, '')
    if (h === 'ios') {
      reportedIOS = true
      continue
    }
    const os = patterns.find(([, pattern]) => pattern.test(h))?.[0]
    if (!os || (result && os !== result)) return
    result = os
  }
  // Legacy ADE records can pair the iOS family name with an iPad product.
  if (reportedIOS && !result) return 'iOS'
  if (reportedIOS && result !== 'iOS' && result !== 'iPadOS') return
  return result
}
const validVersion = (s: string) =>
  typeof s === 'string' && /^[0-9]{1,5}(\.[0-9]{1,5}){0,2}$/.test(s)
function before(a: string, b: string): boolean {
  const x = a.split('.').map(Number),
    y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0)
    if (diff) return diff < 0
  }
  return false
}
export function validAccessRights(mask: number): boolean {
  return (
    Number.isInteger(mask) &&
    mask > 0 &&
    mask <= 8191 &&
    (!(mask & 2) || !!(mask & 1)) &&
    (!(mask & 128) || !!(mask & 64))
  )
}
/** Verify reported enrollment state. This does not enroll the device. */
export function checkEnrollment(t: Target): Code {
  const methods = own(data().enrollment, t?.platform)
  if (!methods) return 'platform'
  const min = own(methods, t.enrollment)
  if (!min) return 'enrollment'
  if (!validVersion(t.version) || before(t.version, min)) return 'version'
  if (
    (t.sharedIPad !== undefined && typeof t.sharedIPad !== 'boolean') ||
    (t.sharedIPad && (t.platform !== 'iPadOS' || t.enrollment !== 'automated'))
  )
    return 'sharedIPad'
  if (t.platform === 'watchOS') {
    const pair = t.pairedIPhone
    if (
      pair?.managed !== true ||
      pair.supervised !== true ||
      !validVersion(pair.version) ||
      before(pair.version, '17')
    )
      return 'pairing'
  }
  if (
    (t.supervised !== undefined && typeof t.supervised !== 'boolean') ||
    (t.supervised && t.enrollment === 'accountUser')
  )
    return 'supervision'
  if (
    (t.enrollment === 'automated' ||
      (t.platform === 'macOS' &&
        t.enrollment !== 'accountUser' &&
        !before(t.version, '11'))) &&
    t.supervised !== true
  )
    return 'supervision'
  if (
    t.channel !== undefined &&
    t.channel !== 'device' &&
    (t.channel !== 'user' || (t.platform !== 'macOS' && !t.sharedIPad))
  )
    return 'channel'
  if (
    t.accessRights !== undefined &&
    t.accessRights !== 0 &&
    !validAccessRights(t.accessRights)
  )
    return 'accessRights'
  return 'ok'
}
function applies(t: Target, r?: Rule): Code {
  if (!r) return 'unsupported'
  if (before(t.version, r.minimum)) return 'version'
  if (r.removed && !before(t.version, r.removed)) return 'removed'
  if (r.sharedOnly && !t.sharedIPad) return 'sharedIPad'
  const channel = t.channel ?? 'device'
  if (t.sharedIPad && !r.sharedChannels?.length) return 'sharedIPad'
  if (!(t.sharedIPad ? r.sharedChannels : r.channels)?.includes(channel))
    return 'channel'
  if (r.automated && t.enrollment !== 'automated') return 'enrollment'
  const user = t.enrollment === 'accountUser'
  if (
    (user &&
      (r.userEnrollment === 'forbidden' || r.userEnrollment === 'ignored')) ||
    (!user && r.userEnrollment === 'required')
  )
    return 'enrollment'
  if (r.supervised && !t.supervised) return 'supervision'
  if (
    r.enrollments &&
    !r.enrollments.includes(
      user ? 'user' : t.supervised ? 'supervised' : 'device',
    )
  )
    return 'enrollment'
  if (r.userApproved && t.userApproved !== true && t.enrollment !== 'automated')
    return 'userApproval'
  if (
    !user &&
    r.accessRights &&
    ((t.accessRights ?? 0) & r.accessRights) !== r.accessRights
  )
    return 'accessRights'
  return 'ok'
}
/** Capability preflight only. Use validate or a builder to check the actual fields. */
export function check(t: Target, kind: Kind, id: string): Code {
  const state = checkEnrollment(t)
  if (state !== 'ok') return state
  return applies(t, resolve(t.platform, entry(kind, id)))
}
function dictionary(x: unknown): x is Dictionary {
  return (
    x !== null &&
    typeof x === 'object' &&
    (Object.getPrototypeOf(x) === Object.prototype ||
      Object.getPrototypeOf(x) === null)
  )
}
function matches(x: unknown, f: Field): boolean {
  if (f.values && !f.values.includes(x as string | number)) return false
  if (
    typeof x === 'number' &&
    ((f.min !== undefined && x < f.min) || (f.max !== undefined && x > f.max))
  )
    return false
  switch (f.type) {
    case 'integer':
      return Number.isSafeInteger(x)
    case 'real':
      return typeof x === 'number' && Number.isFinite(x)
    case 'string':
    case 'boolean':
      return typeof x === f.type
    case 'array':
      return Array.isArray(x)
    case 'date':
      return x instanceof Date && Number.isFinite(x.getTime())
    case 'data':
      return x instanceof Uint8Array
    case 'dictionary':
      return dictionary(x)
    case 'any':
      return x !== undefined && x !== null
    default:
      return false
  }
}
function validateChildren(
  t: Target,
  values: unknown,
  kind: 'query' | 'setting' | 'status',
): Code {
  if (!Array.isArray(values) || !values.length) return 'invalidField'
  for (const item of values) {
    const id =
      kind === 'query'
        ? item
        : dictionary(item)
          ? own(item, kind === 'setting' ? 'Item' : 'Name')
          : undefined
    if (typeof id !== 'string') return 'invalidField'
    const code =
      kind === 'setting' ? validate(t, kind, id, item) : check(t, kind, id)
    if (code !== 'ok') return code
  }
  return 'ok'
}
function secureProfile(value: unknown): boolean {
  if (typeof value !== 'string' || !/^(https):\/\/[^\s\\]+$/i.test(value))
    return false
  try {
    const url = new URL(value)
    return (
      !!url.hostname &&
      !url.username &&
      !url.password &&
      !value.includes('#') &&
      !/^https:\/\/[^/?]*@/i.test(value)
    )
  } catch {
    return false
  }
}
function validateMDM(t: Target, v: Dictionary): Code {
  if (
    v.AccessRights !== undefined &&
    !validAccessRights(v.AccessRights as number)
  )
    return 'accessRights'
  if (
    !secureProfile(v.ServerURL) ||
    (v.CheckInURL !== undefined && !secureProfile(v.CheckInURL))
  )
    return 'invalidField'
  if (
    !/^com\.apple\.mgmt\.[^\s]+$/.test(String(v.Topic)) ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(
      String(v.IdentityCertificateUUID),
    )
  )
    return 'invalidField'
  if (
    (t.enrollment === 'accountUser' || t.enrollment === 'accountDevice') &&
    !String(v.AssignedManagedAppleID ?? '').trim()
  )
    return 'requiredField'
  const caps = new Set<string>()
  for (const name of (v.ServerCapabilities ?? []) as unknown[]) {
    if (
      typeof name !== 'string' ||
      caps.has(name) ||
      ![
        'com.apple.mdm.per-user-connections',
        'com.apple.mdm.token',
        'com.apple.mdm.bootstraptoken',
      ].includes(name)
    )
      return 'invalidField'
    caps.add(name)
  }
  if (
    (t.platform === 'macOS' || t.sharedIPad) &&
    !caps.has('com.apple.mdm.per-user-connections')
  )
    return 'requiredField'
  if (caps.has('com.apple.mdm.bootstraptoken')) {
    const min = {
      macOS: '11',
      iOS: '26',
      iPadOS: '26',
      visionOS: '26',
      tvOS: '',
      watchOS: '',
    }[t.platform]
    if (!min) return 'unsupported'
    if (before(t.version, min)) return 'version'
  }
  return 'ok'
}
/** Validate the fields inside the command, payload or declaration envelope. */
export function validate(
  t: Target,
  kind: Kind,
  id: string,
  values: Dictionary = {},
): Code {
  const code = check(t, kind, id)
  if (code !== 'ok') return code
  if (!dictionary(values)) return 'invalidField'
  const spec = entry(kind, id)!
  for (const name of Object.keys(values).sort()) {
    const key = own(spec.fields, name) ? name : 'ANY'
    const field = own(spec.fields, key)
    if (
      !field ||
      [
        'PayloadType',
        'PayloadIdentifier',
        'PayloadVersion',
        'PayloadUUID',
      ].includes(name)
    )
      return 'unknownField'
    const supported = applies(t, resolve(t.platform, spec, key))
    if (supported !== 'ok') return supported
    if (!matches(values[name], field)) return 'invalidField'
  }
  for (const [name, field] of Object.entries(spec.fields)) {
    if (
      field.required &&
      name !== 'ANY' &&
      !Object.hasOwn(values, name) &&
      applies(t, resolve(t.platform, spec, name)) === 'ok'
    )
      return 'requiredField'
  }
  if (kind === 'command') {
    if (id === 'DeviceInformation')
      return validateChildren(t, values.Queries, 'query')
    if (id === 'Settings')
      return validateChildren(t, values.Settings, 'setting')
    if (
      id === 'EnableLostMode' &&
      ![values.Message, values.PhoneNumber].some(
        (s) => typeof s === 'string' && s.trim(),
      )
    )
      return 'requiredField'
  }
  if (kind === 'declaration') {
    if (id === 'com.apple.configuration.management.status-subscriptions')
      return validateChildren(t, values.StatusItems, 'status')
    if (
      id === 'com.apple.configuration.watch.enrollment' &&
      !secureProfile(values.EnrollmentProfileURL)
    )
      return 'invalidField'
  }
  if (kind === 'payload' && id === 'com.apple.mdm')
    return validateMDM(t, values)
  return 'ok'
}
function requireValid(code: Code) {
  if (code !== 'ok') throw new TypeError(code)
}
export function command(
  t: Target,
  uuid: string,
  type: mdm.CommandType,
  values: Dictionary = {},
) {
  requireValid(validate(t, 'command', type, values))
  return mdm.command(uuid, type, values)
}
export function payload<P extends OS>(
  t: Target<P>,
  type: PayloadFor<NoInfer<P>>,
  identity: profiles.Identity,
  settings: Dictionary,
) {
  requireValid(validate(t, 'payload', type, settings))
  return profiles.payload(type, identity, settings)
}
export function declaration(
  t: Target,
  type: ddm.DeclarationType,
  id: string,
  token: string,
  values: Dictionary,
) {
  requireValid(validate(t, 'declaration', type, values))
  return ddm.declaration(type, id, token, values)
}
