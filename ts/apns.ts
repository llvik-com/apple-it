import { type Transport, ServiceError } from './service.js'
export { ServiceError, type Transport }
export interface Wake {
  deviceToken: string
  topic: string
  pushMagic: string
  expiration?: number
  signal?: AbortSignal
  id?: string
}
export class InvalidWake extends TypeError {}
const providerIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
async function send(message: Wake, transport: Transport): Promise<Response> {
  const { deviceToken, topic, pushMagic, expiration = 0, signal } = message
  if (
    typeof deviceToken !== 'string' ||
    !/^(?:[0-9a-fA-F]{2})+$/.test(deviceToken) ||
    !/^com\.apple\.mgmt\.[A-Za-z0-9][A-Za-z0-9._-]{0,238}$/.test(topic) ||
    typeof pushMagic !== 'string' ||
    !pushMagic.trim() ||
    (message.id !== undefined && !providerIdPattern.test(message.id)) ||
    !Number.isSafeInteger(expiration) ||
    expiration < 0
  )
    throw new InvalidWake('Invalid MDM wake')
  const response = await transport(
    new URL('https://api.push.apple.com/3/device/' + deviceToken),
    {
      method: 'POST',
      redirect: 'manual',
      signal: signal ?? AbortSignal.timeout(10000),
      headers: {
        'content-type': 'application/json',
        'apns-push-type': 'mdm',
        'apns-topic': topic,
        'apns-priority': '10',
        ...(message.id ? { 'apns-id': message.id } : {}),
        'apns-expiration': String(expiration),
      },
      body: JSON.stringify({ mdm: pushMagic }),
    },
  )
  return response
}
/** Bind the transport to this organization's MDM certificate and private key. */
export async function wake(
  message: Wake,
  transport: Transport,
): Promise<string | null> {
  const response = await send(message, transport)
  await response.body?.cancel()
  if (response.status !== 200) throw new ServiceError(response.status)
  return response.headers.get('apns-id')
}

export interface Outcome {
  state: 'sent' | 'retry' | 'failed'
  error?: string
  delay?: number
  invalidate?: boolean
  invalidatedAtMs?: number
  providerApnsId?: string
}

function delaySeconds(headers: Headers, minimum: number): number {
  const value = headers.get('Retry-After')
  if (!value) return minimum
  const seconds = /^\d+$/.test(value)
    ? Number(value)
    : Math.ceil((Date.parse(value) - Date.now()) / 1000)
  if (!Number.isFinite(seconds)) return minimum
  return Math.max(minimum, Math.min(seconds, 30 * 24 * 60 * 60))
}

async function readProviderError(
  response: Response,
): Promise<Record<string, unknown> | undefined> {
  if (!response.body) return undefined
  const reader = response.body.getReader()
  const buffer = new Uint8Array(2_048)
  let size = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) {
        const data: unknown = JSON.parse(
          new TextDecoder().decode(buffer.subarray(0, size)),
        )
        return data && typeof data === 'object' && !Array.isArray(data)
          ? (data as Record<string, unknown>)
          : undefined
      }
      if (size + chunk.value.length > buffer.length) return undefined
      buffer.set(chunk.value, size)
      size += chunk.value.length
    }
  } catch {
    return undefined
  } finally {
    void reader.cancel().catch(() => {})
  }
}

export async function classifyResponse(
  response: Response,
  attempts: number,
): Promise<Outcome> {
  if (response.status === 410) {
    const timestamp = (await readProviderError(response))?.timestamp
    const invalidatedAtMs =
      typeof timestamp === 'number' &&
      Number.isSafeInteger(timestamp) &&
      timestamp >= 0
        ? timestamp
        : undefined
    return {
      state: 'failed',
      error: 'apns_token_unregistered',
      invalidate: true,
      invalidatedAtMs,
    }
  }
  if (response.status === 403) {
    const reason = (await readProviderError(response))?.reason
    const certificateRejected =
      reason === 'BadCertificate' ||
      reason === 'BadCertificateEnvironment' ||
      reason === 'MissingProviderToken'
    return {
      state: 'failed',
      error: certificateRejected
        ? 'apns_certificate_rejected'
        : 'apns_http_403',
    }
  }
  if (response.status === 400 || response.status === 429) {
    const reason = (await readProviderError(response))?.reason
    if (reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic') {
      return { state: 'failed', error: 'apns_token_rejected', invalidate: true }
    }
    if (response.status === 429 && reason !== 'TooManyProviderTokenUpdates') {
      const delay = delaySeconds(
        response.headers,
        Math.min(60 * 2 ** (attempts - 1), 900),
      )
      return { state: 'retry', error: 'apns_rate_limited', delay }
    }
  } else {
    void response.body?.cancel().catch(() => {})
  }
  if (response.status === 200) {
    const providerId = response.headers.get('apns-id')
    return {
      state: 'sent',
      providerApnsId:
        providerId && providerIdPattern.test(providerId)
          ? providerId.toLowerCase()
          : undefined,
    }
  }
  if (response.status >= 500 && response.status <= 599) {
    // Apple allows provider retries after 15 minutes for these responses.
    const delay = delaySeconds(
      response.headers,
      Math.min(900 * 2 ** (attempts - 1), 3_600),
    )
    return { state: 'retry', error: 'apns_provider_unavailable', delay }
  }
  return { state: 'failed', error: `apns_http_${response.status}` }
}

/** Send exactly once. Delays are recommendations for the caller's durable queue. */
export async function deliver(
  message: Wake,
  transport: Transport,
  attempt = 1,
): Promise<Outcome> {
  if (!Number.isInteger(attempt) || attempt < 1)
    throw new TypeError('Invalid attempt')
  const response = await send(message, transport)
  if (response.status >= 300 && response.status < 400) {
    void response.body?.cancel().catch(() => {})
    throw new ServiceError(response.status)
  }
  return classifyResponse(response, attempt)
}
