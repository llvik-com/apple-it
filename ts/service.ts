export type Transport = (url: URL, init: RequestInit) => Promise<Response>
export type Endpoint = { method: string; path: string; body: boolean }
export type Options<E extends Endpoint> = {
  query?: Record<string, string>
  signal?: AbortSignal
} & (E['body'] extends true ? { body: object } : { body?: never })
export class ServiceError extends Error {
  readonly status: number
  constructor(status: number) {
    super('Apple service request failed (HTTP ' + status + ')')
    this.status = status
  }
}
export function credential(value: string) {
  if (typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value))
    throw new TypeError('Invalid service credential')
  return value
}
export function service<C extends Record<string, Endpoint>>(
  origin: string,
  catalog: C,
  headers: Record<string, string>,
  transport: Transport,
) {
  // Take private copies so later edits to an exported catalog cannot redirect a request.
  const routes = new Map(
    Object.entries(catalog).map(([op, e]) => [op, { ...e }]),
  )
  return async function request<K extends keyof C & string>(
    op: K,
    options: Options<C[K]>,
  ): Promise<Record<string, unknown>> {
    const route = routes.get(op)
    if (
      !route ||
      route.body !== (options.body !== undefined) ||
      options.body === null
    )
      throw new TypeError('Invalid operation or body')
    const url = new URL(origin + route.path)
    url.search = new URLSearchParams(options.query).toString()
    return send(
      transport,
      url,
      route.method,
      headers,
      options.body,
      options.signal,
    )
  }
}
export async function send(
  transport: Transport,
  url: URL,
  method: string,
  headers: Record<string, string>,
  body?: object,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const response = await transport(url, {
    method,
    headers: {
      accept: 'application/json',
      ...headers,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    redirect: 'manual',
    signal: signal ?? AbortSignal.timeout(10000),
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new ServiceError(response.status)
  }
  if (response.status === 204 || !response.body) return {}
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let text = '',
    total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > 8 * 1024 * 1024) {
        await reader.cancel()
        throw new ServiceError(502)
      }
      text += decoder.decode(value, { stream: true })
    }
    if (!total) return {}
    if (
      response.headers
        .get('content-type')
        ?.split(';')[0]
        .trim()
        .toLowerCase() !== 'application/json'
    )
      throw new ServiceError(502)
    const result = JSON.parse(text + decoder.decode())
    if (!result || typeof result !== 'object' || Array.isArray(result))
      throw new ServiceError(502)
    return result
  } catch {
    throw new ServiceError(502)
  } finally {
    reader.releaseLock()
  }
}
