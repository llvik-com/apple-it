import { operations } from './operations.js'
export { version, operations } from './operations.js'
export type Operation = keyof typeof operations
type Endpoint<K extends Operation> = (typeof operations)[K]
type Options<K extends Operation> = {
  query?: Record<string, string>
  signal?: AbortSignal
} & (Endpoint<K>['path'] extends `${string}{id}${string}`
  ? { id: string }
  : { id?: never }) &
  (Endpoint<K>['body'] extends true ? { body: object } : { body?: never })

export class AppleError extends Error {
  readonly status: number
  constructor(status: number) {
    super('Apple Business request failed')
    this.status = status
  }
}
export interface Resource {
  type: string
  id: string
  attributes?: Record<string, unknown>
}
export interface Document {
  data: Resource | Resource[] | null
  meta?: { paging?: { nextCursor?: string } }
  links?: { next?: string }
  included?: Resource[]
}

// Authentication stays with the caller. Never accept a server URL or follow pagination links.
export function appleBusiness(token: string, fetcher: typeof fetch = fetch) {
  return async function request<K extends Operation>(
    operation: K,
    options: Options<K>,
  ): Promise<Document> {
    if (!Object.hasOwn(operations, operation))
      throw new TypeError('Unknown operation')
    const { method, path, body } = operations[operation]
    if (
      path.includes('{id}') !== (options.id !== undefined) ||
      (options.id !== undefined &&
        !/^[a-zA-Z0-9_-]{1,256}$/.test(options.id)) ||
      body !== (options.body !== undefined)
    )
      throw new TypeError('Invalid request')
    const url = new URL(
      'https://api-business.apple.com' + path.replace('{id}', options.id ?? ''),
    )
    url.search = new URLSearchParams(options.query).toString()
    const response = await fetcher(url, {
      method,
      redirect: 'manual',
      signal: options.signal ?? AbortSignal.timeout(10000),
      headers: {
        accept: 'application/json',
        authorization: 'Bearer ' + token,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(options.body) : undefined,
    })
    if (response.status === 204) return { data: null }
    if (
      !response.ok ||
      response.headers
        .get('content-type')
        ?.split(';')[0]
        .trim()
        .toLowerCase() !== 'application/json' ||
      !response.body
    ) {
      await response.body?.cancel()
      throw new AppleError(response.status)
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
    let total = 0,
      text = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if ((total += value.byteLength) > 2 * 1024 * 1024) {
        await reader.cancel()
        throw new AppleError(502)
      }
      text += decoder.decode(value, { stream: true })
    }
    const doc = JSON.parse(text + decoder.decode())
    if (!doc || typeof doc !== 'object' || !Object.hasOwn(doc, 'data'))
      throw new AppleError(502)
    return doc
  }
}
