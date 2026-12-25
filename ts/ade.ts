import { operations } from './ade-operations.js'
import {
  credential,
  send,
  service,
  type Transport,
  ServiceError,
} from './service.js'
export { operations, ServiceError, type Transport }
export type Operation = keyof typeof operations
const origin = 'https://mdmenrollment.apple.com'
const headers = {
  'x-server-protocol-version': '10',
  'user-agent': 'apple-it-ts/1',
}
/** Supply an OAuth 1.0a Authorization header signed for GET /session. */
export async function session(
  authorization: string,
  transport: Transport = fetch,
  signal?: AbortSignal,
) {
  if (!/^OAuth .+/.test(credential(authorization)))
    throw new TypeError('Expected an OAuth 1.0a header')
  const result = await send(
    transport,
    new URL(origin + '/session'),
    'GET',
    { ...headers, authorization },
    undefined,
    signal,
  )
  const token = result.auth_session_token
  if (typeof token !== 'string' || !token.trim()) throw new ServiceError(502)
  return credential(token)
}
export function client(sessionToken: string, transport: Transport = fetch) {
  return service(
    origin,
    operations,
    { ...headers, 'x-adm-auth-session': credential(sessionToken) },
    transport,
  )
}

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
const requestTimeoutMs = 8_000
const redirectStatuses = new Set([301, 302, 303, 307, 308])

export interface AdeToken {
  consumer_key: string
  consumer_secret: string
  access_token: string
  access_secret: string
  access_token_expiry?: string
}

export type AdeErrorCode =
  | 'ade_invalid_token'
  | 'ade_expired_token'
  | 'ade_credentials_rejected'
  | 'ade_terms_not_signed'
  | 'ade_access_denied'
  | 'ade_cursor_invalid'
  | 'ade_unavailable'
  | 'ade_rate_limited'
  | 'ade_invalid_response'
  | 'ade_request_rejected'

export class AdeError extends Error {
  readonly code: AdeErrorCode
  readonly retryAfterSeconds: number

  constructor(code: AdeErrorCode, retryAfterSeconds = 0) {
    super(code)
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
  }
}

function objectValue(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export function isoTime(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:?\d\d)$/.test(
      value,
    ) &&
    Number.isFinite(Date.parse(value))
  )
}

function tokenField(value: unknown): value is string {
  return typeof value === 'string' && /^[!-~]{1,1024}$/.test(value)
}

export function parseToken(input: unknown): AdeToken {
  let raw = input
  if (typeof input === 'string') {
    if (input.length > 16_384) throw new AdeError('ade_invalid_token')
    const text = input.trim()
    // Apple's decrypted download may include the text/plain MIME headers.
    const mime =
      /^Content-Type:[^\r\n]+(?:\r?\n[^\r\n]+)*?\r?\n\r?\n({[\s\S]+})$/i.exec(
        text,
      )
    try {
      raw = JSON.parse(mime ? mime[1] : text)
    } catch {
      throw new AdeError('ade_invalid_token')
    }
  }
  const {
    consumer_key,
    consumer_secret,
    access_token,
    access_secret,
    access_token_expiry,
  } = objectValue(raw)
  if (
    !tokenField(consumer_key) ||
    !tokenField(consumer_secret) ||
    !tokenField(access_token) ||
    !tokenField(access_secret)
  ) {
    throw new AdeError('ade_invalid_token')
  }
  if (access_token_expiry !== undefined && !isoTime(access_token_expiry))
    throw new AdeError('ade_invalid_token')
  if (access_token_expiry && Date.parse(access_token_expiry) <= Date.now())
    throw new AdeError('ade_expired_token')
  return {
    consumer_key,
    consumer_secret,
    access_token,
    access_secret,
    access_token_expiry,
  }
}

function oauthEscape(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

async function oauthHeader(token: AdeToken): Promise<string> {
  const oauth: Record<string, string> = {
    oauth_consumer_key: token.consumer_key,
    oauth_nonce: crypto.randomUUID().replaceAll('-', ''),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: token.access_token,
    oauth_version: '1.0',
  }
  const normalized = Object.keys(oauth)
    .sort()
    .map((name) => `${name}=${oauthEscape(oauth[name])}`)
    .join('&')
  const signatureBase = ['GET', `${origin}/session`, normalized]
    .map(oauthEscape)
    .join('&')
  const signingKey = `${oauthEscape(token.consumer_secret)}&${oauthEscape(token.access_secret)}`
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(signingKey),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(signatureBase),
  )
  oauth.oauth_signature = btoa(
    String.fromCharCode(...new Uint8Array(signature)),
  )
  return (
    'OAuth realm="ADM", ' +
    Object.entries(oauth)
      .map(([name, value]) => `${name}="${oauthEscape(value)}"`)
      .join(', ')
  )
}

function sessionToken(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z\d._~+/=-]{1,2048}$/.test(value))
    throw new AdeError('ade_invalid_response')
  return value
}

async function readPayload(response: Response, limit: number): Promise<string> {
  if (
    !response.body ||
    Number(response.headers.get('content-length')) > limit
  ) {
    await response.body?.cancel().catch(() => {})
    throw new AdeError('ade_invalid_response')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let used = 0
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      if (used + chunk.value.length > limit) {
        await reader.cancel().catch(() => {})
        throw new AdeError('ade_invalid_response')
      }
      chunks.push(chunk.value)
      used += chunk.value.length
    }
  } catch (error) {
    if (error instanceof AdeError) throw error
    throw new AdeError('ade_unavailable')
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(used)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  try {
    return decoder.decode(bytes)
  } catch {
    throw new AdeError('ade_invalid_response')
  }
}

async function readJson(
  response: Response,
  limit: number,
): Promise<Record<string, unknown>> {
  const payload = await readPayload(response, limit)
  try {
    const result = JSON.parse(payload)
    if (!result || typeof result !== 'object' || Array.isArray(result))
      throw new AdeError('ade_invalid_response')
    return result
  } catch {
    throw new AdeError('ade_invalid_response')
  }
}

function retryAfter(response: Response): number {
  const value = response.headers.get('retry-after')?.trim()
  if (!value) return 0
  const seconds = /^\d+$/.test(value)
    ? Number(value)
    : Math.ceil((Date.parse(value) - Date.now()) / 1_000)
  return Number.isNaN(seconds) ? 0 : Math.max(0, Math.min(seconds, 86_400))
}

async function appleError(
  response: Response,
  session: boolean,
): Promise<AdeError> {
  const delay = retryAfter(response)
  if (response.status === 400 || response.status === 403) {
    const payload = await readPayload(response, 4096).catch(() => '')
    let code: unknown = payload.trim()
    try {
      const value: unknown = JSON.parse(payload)
      code = typeof value === 'string' ? value : objectValue(value).error
    } catch {
      // Apple also returns bare text error codes.
    }
    if (
      !session &&
      response.status === 400 &&
      (code === 'INVALID_CURSOR' ||
        code === 'EXPIRED_CURSOR' ||
        code === 'EXHAUSTED_CURSOR')
    ) {
      return new AdeError('ade_cursor_invalid')
    }
    if (response.status === 403) {
      return new AdeError(
        code === 'T_C_NOT_SIGNED'
          ? 'ade_terms_not_signed'
          : 'ade_access_denied',
        delay,
      )
    }
  } else {
    await response.body?.cancel().catch(() => {})
  }
  if (response.status === 401)
    return new AdeError('ade_credentials_rejected', delay)
  if (response.status === 429) return new AdeError('ade_rate_limited', delay)
  if (response.status >= 500) return new AdeError('ade_unavailable', delay)
  return new AdeError('ade_request_rejected', delay)
}

export type EnrollmentOperation =
  | 'fetchDevices'
  | 'syncDevices'
  | 'defineProfile'
  | 'assignProfile'
  | 'getAccount'
/** One connection per server token. Use sequentially within one synchronization job. */
export function connection(
  token: AdeToken,
  options: {
    fetcher?: (url: string, init: RequestInit) => Promise<Response>
    beforePost?: () => Promise<void>
    userAgent?: string
  } = {},
) {
  const fetcher = options.fetcher ?? fetch
  token = parseToken(token)
  const appleHeaders = {
    ...headers,
    'user-agent': options.userAgent ?? headers['user-agent'],
  }
  let session: string | undefined

  async function request(path: string, init: RequestInit) {
    let response: Response
    try {
      response = await fetcher(origin + path, {
        ...init,
        redirect: 'manual',
        signal: AbortSignal.timeout(requestTimeoutMs),
      })
    } catch {
      throw new AdeError('ade_unavailable')
    }
    if (redirectStatuses.has(response.status)) {
      await response.body?.cancel().catch(() => {})
      throw new AdeError('ade_unavailable')
    }
    return response
  }

  async function authenticate(): Promise<string> {
    const response = await request('/session', {
      method: 'GET',
      headers: { ...appleHeaders, authorization: await oauthHeader(token) },
    })
    if (!response.ok) throw await appleError(response, true)
    return sessionToken((await readJson(response, 8_192)).auth_session_token)
  }

  return async (
    operation: EnrollmentOperation,
    body?: object,
  ): Promise<Record<string, unknown>> => {
    if (
      ![
        'fetchDevices',
        'syncDevices',
        'defineProfile',
        'assignProfile',
        'getAccount',
      ].includes(operation)
    )
      throw new AdeError('ade_request_rejected')
    if (
      token.access_token_expiry &&
      Date.parse(token.access_token_expiry) <= Date.now()
    )
      throw new AdeError('ade_expired_token')
    const { method, path, body: required } = operations[operation]
    if (required !== !!body) throw new AdeError('ade_request_rejected')
    const send = async (currentSession: string) => {
      if (required) await options.beforePost?.()
      return request(path, {
        method,
        headers: {
          ...appleHeaders,
          'x-adm-auth-session': currentSession,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
    }
    let response = await send((session ??= await authenticate()))
    if (response.status === 401) {
      await response.body?.cancel().catch(() => {})
      response = await send((session = await authenticate()))
    }
    if (!response.ok) throw await appleError(response, false)
    const replacement = response.headers.get('x-adm-auth-session')
    const payload = await readJson(
      response,
      required ? 4 * 1024 * 1024 : 32 * 1024,
    )
    if (replacement !== null) session = sessionToken(replacement)
    return payload
  }
}

export function serverId(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(value)
  ) {
    throw new AdeError('ade_invalid_response')
  }
  return value.replaceAll('-', '').toLowerCase()
}
