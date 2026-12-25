import { type Transport, ServiceError } from './service.js'
export { ServiceError, type Transport }
export interface Wake {
  deviceToken: string
  topic: string
  pushMagic: string
  expiration?: number
  signal?: AbortSignal
}
/** Bind the transport to this organization's MDM certificate and private key. */
export async function wake(
  message: Wake,
  transport: Transport,
): Promise<string | null> {
  const { deviceToken, topic, pushMagic, expiration = 0, signal } = message
  if (
    typeof deviceToken !== 'string' ||
    !/^(?:[0-9a-fA-F]{2})+$/.test(deviceToken) ||
    !/^com\.apple\.mgmt\.[A-Za-z0-9][A-Za-z0-9._-]{0,238}$/.test(topic) ||
    typeof pushMagic !== 'string' ||
    !pushMagic.trim() ||
    !Number.isSafeInteger(expiration) ||
    expiration < 0
  )
    throw new TypeError('Invalid MDM wake')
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
        'apns-expiration': String(expiration),
      },
      body: JSON.stringify({ mdm: pushMagic }),
    },
  )
  await response.body?.cancel()
  if (response.status !== 200) throw new ServiceError(response.status)
  return response.headers.get('apns-id')
}
