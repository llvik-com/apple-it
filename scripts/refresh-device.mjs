import { execFileSync } from 'node:child_process'
// Usage: node refresh-device.mjs <apple/device-management checkout> [DocC cache]
import { readFile, writeFile, readdir, mkdir, copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const [checkout, cache] = process.argv.slice(2).map((p) => resolve(p))
if (!checkout) throw Error('Supply an apple/device-management checkout')
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
await copyFile(checkout + '/LICENSE.txt', 'LICENSE.apple-device-management.txt')
import { recordContract } from './apple-contract.mjs'
const contracts = {}
const pages = new Map()
async function doc(slug) {
  if (!pages.has(slug)) {
    if (cache)
      pages.set(
        slug,
        JSON.parse(await readFile(cache + '/' + slug + '.json', 'utf8')),
      )
    else {
      const r = await fetch(
        'https://developer.apple.com/tutorials/data/documentation/devicemanagement/' +
          slug +
          '.json',
        { signal: AbortSignal.timeout(20000) },
      )
      if (!r.ok) throw Error('Check Apple DocC ' + slug)
      pages.set(slug, await r.json())
    }
  }
  return pages.get(slug)
}
for (const [service, index, sections, extra, origin] of [
  [
    'ade',
    'device-assignment',
    [
      'Device management',
      'Profile management',
      'Account-driven enrollment service discovery',
    ],
    ['account-detail'],
    'https://mdmenrollment.apple.com',
  ],
  [
    'vpp',
    'app-book-and-subscription-management',
    [
      'Configuration management',
      'Asset management',
      'Subscription management',
      'User management',
      'Event management',
    ],
    ['client-config-71glv'],
    'https://vpp.itunes.apple.com',
  ],
]) {
  const page = await doc(index)
  const slugs = sections
    .flatMap((title) =>
      page.topicSections
        .find((s) => s.title === title)
        .identifiers.map((id) => page.references[id].url.split('/').pop()),
    )
    .concat(extra)
  const catalog = {}
  for (const slug of slugs) {
    const name =
      {
        'account-detail': 'getAccount',
        'client-config-71glv': 'getClientConfig',
        'client-config-4szk1': 'setClientConfig',
        'events-status': 'eventStatus',
      }[slug] ??
      slug
        .replace(/-[a-z0-9]*[0-9][a-z0-9]*$/, '')
        .replace(/-(.)/g, (_, x) => x.toUpperCase())
    assert.match(name, /^[a-z][a-zA-Z]+$/)
    assert(!Object.hasOwn(catalog, name))
    const definition = await doc(slug)
    contracts[slug] = recordContract(definition)
    const parts = definition.primaryContentSections
    const [method, url] = parts
      .find((s) => s.kind === 'restEndpoint')
      .tokens.map((t) => t.text)
      .join('')
      .split(' ')
    assert.match(method, /^(GET|POST|DELETE|PUT|PATCH)$/)
    assert(
      url.startsWith(origin + '/') &&
        /^\/[A-Za-z0-9/-]+$/.test(url.slice(origin.length)),
    )
    const body = parts.find((s) => s.kind === 'restBody')
    if (body) assert.equal(body.mimeType, 'application/json')
    catalog[name] = { method, path: url.slice(origin.length), body: !!body }
  }
  await writeFile(
    'spec/' + service + '.json',
    JSON.stringify(catalog, null, 2) + '\n',
  )
}
await writeFile(
  'spec/device-contracts.json',
  JSON.stringify(contracts, null, 2) + '\n',
)
const types = {}
for (const [mod, specs] of Object.entries({
  mdm: [
    ['commands', 'CommandType', 'mdm/commands', 'requesttype'],
    ['checkIns', 'CheckInType', 'mdm/checkin', 'requesttype'],
  ],
  profiles: [['payloadTypes', 'PayloadType', 'mdm/profiles', 'payloadtype']],
  ddm: [
    [
      'declarationTypes',
      'DeclarationType',
      'declarative/declarations',
      'declarationtype',
    ],
    ['statusItems', 'StatusItem', 'declarative/status', 'statusitemtype'],
  ],
})) {
  types[mod] = {}
  for (const [name, type, dir, field] of specs) {
    const root = checkout + '/' + dir
    const list = []
    for (const file of (await readdir(root, { recursive: true })).filter((x) =>
      x.endsWith('.yaml'),
    )) {
      // These describe nested dictionaries, not declarations or status items.
      if (
        file.startsWith('assets/credentials/') ||
        file === 'statusreason.yaml'
      )
        continue
      const yaml = await readFile(root + '/' + file, 'utf8')
      const value = yaml.match(
        new RegExp('^  ' + field + ': ([a-zA-Z0-9_.-]+)$', 'm'),
      )?.[1]
      if (!value) throw Error('Check payload in ' + file)
      // Exclude abstract base schemas and synthetic test items.
      if (
        !['any', 'CommonPayloadKeys', 'TopLevel'].includes(value) &&
        !value.startsWith('test.') &&
        !value.endsWith('.management.test')
      )
        list.push(value)
    }
    const values = [...new Set(list)].sort()
    assert(values.length)
    console.log(name, values.length)
    types[mod][name] = { type, values }
  }
}
await writeFile('spec/types.json', JSON.stringify(types, null, 2) + '\n')

execFileSync('python3', ['scripts/refresh-platform.py', checkout], {
  stdio: 'inherit',
})
