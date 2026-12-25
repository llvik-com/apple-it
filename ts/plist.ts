import { SaxesParser } from 'saxes'

export const MAX_PLIST_BYTES = 128 * 1024
export const MAX_PROFILE_LIST_RECEIPT_BYTES = 1024 * 1024
export const MAX_DDM_STATUS_REPORT_BYTES = 1024 * 1024
const MAX_PLIST_DEPTH = 24
const MAX_PLIST_ELEMENTS = 8_192
const PLIST_DOCTYPE =
  /^\s*plist\s+PUBLIC\s+(["'])-\/\/Apple(?: Computer)?\/\/DTD PLIST 1\.0\/\/EN\1\s+(["'])https?:\/\/www\.apple\.com\/DTDs\/PropertyList-1\.0\.dtd\2\s*$/
const PLIST_TYPES = new Set([
  'dict',
  'array',
  'key',
  'string',
  'data',
  'integer',
  'real',
  'date',
  'true',
  'false',
])

interface ElementValue {
  name: string
  value: unknown
}

interface ElementFrame {
  name: string
  children: ElementValue[]
  text: string
}

function invalidPlist(): never {
  throw new Error('Invalid MDM plist')
}

function isDictionary(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === null || prototype === Object.prototype
}

function readDictionary(children: ElementValue[]): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null)
  for (let index = 0; index < children.length; index += 2) {
    const key = children[index]
    const value = children[index + 1]
    if (
      key?.name !== 'key' ||
      typeof key.value !== 'string' ||
      !value ||
      value.name === 'key'
    ) {
      invalidPlist()
    }
    if (Object.hasOwn(result, key.value)) invalidPlist()
    result[key.value] = value.value
  }
  return result
}

function readElement(frame: ElementFrame): unknown {
  if (
    frame.name === 'plist' ||
    frame.name === 'dict' ||
    frame.name === 'array'
  ) {
    if (frame.text.trim()) invalidPlist()
    switch (frame.name) {
      case 'plist':
        if (frame.children.length !== 1 || frame.children[0]?.name !== 'dict')
          invalidPlist()
        return frame.children[0].value
      case 'dict':
        return readDictionary(frame.children)
      case 'array':
        if (frame.children.some((child) => child.name === 'key')) invalidPlist()
        return frame.children.map((child) => child.value)
    }
  }

  if (frame.children.length) invalidPlist()
  switch (frame.name) {
    case 'key':
    case 'string':
      return frame.text
    case 'data': {
      const base64 = frame.text.replace(/[\t\n\r ]/g, '')
      if (
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
          base64,
        )
      ) {
        invalidPlist()
      }
      return Uint8Array.from(atob(base64), (character) =>
        character.charCodeAt(0),
      )
    }
    case 'integer': {
      const text = frame.text.trim()
      if (!/^[+-]?\d{1,20}$/.test(text)) invalidPlist()
      const integer = Number(text)
      return Number.isSafeInteger(integer) ? integer : BigInt(text)
    }
    case 'real': {
      const text = frame.text.trim()
      const real = Number(text)
      if (
        !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text) ||
        !Number.isFinite(real)
      ) {
        invalidPlist()
      }
      return real
    }
    case 'date': {
      const text = frame.text.trim()
      const date = new Date(text)
      if (
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(text) ||
        !Number.isFinite(date.getTime())
      ) {
        invalidPlist()
      }
      return date
    }
    case 'true':
    case 'false':
      if (frame.text.trim()) invalidPlist()
      return frame.name === 'true'
    default:
      return invalidPlist()
  }
}

export function parseMdmMessage(
  body: Uint8Array<ArrayBuffer>,
  maxBytes = MAX_PLIST_BYTES,
): Record<string, unknown> {
  if (body.length === 0 || body.length > maxBytes) invalidPlist()

  const frames: ElementFrame[] = []
  let elements = 0
  let message: unknown
  const parser = new SaxesParser({ defaultXMLVersion: '1.0' })
  parser.on('error', invalidPlist)
  parser.on('xmldecl', ({ version, encoding }) => {
    if (
      version !== '1.0' ||
      (encoding !== undefined && encoding.toLowerCase() !== 'utf-8')
    ) {
      invalidPlist()
    }
  })
  parser.on('doctype', (doctype) => {
    // Apple sends this declaration. The parser does not load its external DTD.
    if (!PLIST_DOCTYPE.test(doctype)) invalidPlist()
  })
  parser.on('opentag', ({ name, attributes }) => {
    if (frames.length >= MAX_PLIST_DEPTH || ++elements > MAX_PLIST_ELEMENTS)
      invalidPlist()
    const attributeNames = Object.keys(attributes)
    if (frames.length === 0) {
      if (
        name !== 'plist' ||
        (attributeNames.length > 0 &&
          (attributeNames.length !== 1 || attributes.version !== '1.0'))
      )
        invalidPlist()
    } else if (!PLIST_TYPES.has(name) || attributeNames.length > 0) {
      invalidPlist()
    }
    frames.push({ name, children: [], text: '' })
  })
  const appendText = (text: string) => {
    const frame = frames.at(-1)
    if (frame) frame.text += text
  }
  parser.on('text', appendText)
  parser.on('cdata', appendText)
  parser.on('closetag', () => {
    const frame = frames.pop()
    if (!frame) invalidPlist()
    const value = readElement(frame)
    const parent = frames.at(-1)
    if (parent) {
      parent.children.push({ name: frame.name, value })
    } else {
      message = value
    }
  })

  parser
    .write(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(body),
    )
    .close()
  if (!isDictionary(message)) invalidPlist()
  return message
}

export type Plist =
  | string
  | number
  | boolean
  | Uint8Array
  | readonly Plist[]
  | { [key: string]: Plist }

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function encodeValue(value: Plist): string {
  if (typeof value === 'string')
    return '<string>' + escapeXml(value) + '</string>'
  if (typeof value === 'boolean') return value ? '<true/>' : '<false/>'
  if (typeof value === 'number') return '<integer>' + value + '</integer>'
  if (value instanceof Uint8Array) {
    return (
      '<data>' +
      btoa(Array.from(value, (byte) => String.fromCharCode(byte)).join('')) +
      '</data>'
    )
  }
  if (Array.isArray(value))
    return '<array>' + value.map(encodeValue).join('') + '</array>'
  return (
    '<dict>' +
    Object.entries(value)
      .map(
        ([key, item]) =>
          '<key>' + escapeXml(key) + '</key>' + encodeValue(item),
      )
      .join('') +
    '</dict>'
  )
}

export function encodePlist(
  value: { [key: string]: Plist } | readonly Plist[],
): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">${encodeValue(value)}</plist>`
}
