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
