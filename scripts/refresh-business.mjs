// Update from Apple DocC, or pass a directory of previously downloaded JSON pages.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sources from '../spec/business-sources.json' with { type: 'json' }
import { reconcile, recordContract } from './apple-contract.mjs'
const folder = process.argv[2]
async function readDoc(slug) {
  if (folder)
    return JSON.parse(await readFile(folder + '/' + slug + '.json', 'utf8'))
  const url =
    'https://developer.apple.com/tutorials/data/documentation/applebusinessapi' +
    (slug === 'index' ? '' : '/' + slug) +
    '.json'
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw Error('Could not read Apple DocC page ' + slug)
  return response.json()
}
// Do not silently leave new or removed operations out of a release.
const index = await readDoc('index')
const pages = new Set(
  index.topicSections
    .filter(
      (s) =>
        ![
          'Authentication',
          'Objects and Data Types',
          'Type Aliases',
          'Dictionaries',
        ].includes(s.title),
    )
    .flatMap((s) => s.identifiers.map((id) => index.references[id].url))
    .filter((url) => url.startsWith('/documentation/applebusinessapi/'))
    .map((url) => url.split('/').at(-1)),
)
if (process.env.APPLE_SYNC === '1') {
  const revised = reconcile(sources, pages)
  await writeFile(
    new URL('../spec/business-sources.json', import.meta.url),
    JSON.stringify(revised, null, 2) + '\n',
  )
  for (const k of Object.keys(sources)) delete sources[k]
  Object.assign(sources, revised)
}
const known = new Set(Object.values(sources))
const changes = [...pages.symmetricDifference(known)]
if (changes.length || known.size !== Object.keys(sources).length)
  throw Error('Review sources.json against Apple DocC: ' + changes.join(', '))
const catalog = {}
const contracts = {}
for (const [name, slug] of Object.entries(sources)) {
  const doc = await readDoc(slug)
  const sections = doc.primaryContentSections
  contracts[slug] = recordContract(doc)
  const endpoint = sections
    .find((s) => s.kind === 'restEndpoint')
    .tokens.map((t) => t.text)
    .join('')
  const match =
    /^(GET|POST|PATCH|DELETE) https:\/\/api-business\.apple\.com(\/v1\/[a-zA-Z]+(?:\/(?:\{id\}|[a-zA-Z]+))*)$/.exec(
      endpoint,
    )
  if (!match) throw Error('Review new Apple endpoint ' + slug)
  const [, method, path] = match
  const body = sections.some((s) => s.kind === 'restBody')
  catalog[name] = { method, path, body }
}
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
await writeFile(
  'spec/business-contracts.json',
  JSON.stringify(contracts, null, 2) + '\n',
)
await writeFile('spec/business.json', JSON.stringify(catalog, null, 2) + '\n')
