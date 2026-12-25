import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdtempSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { summary } from './report.mjs'

const [checkout, output, fixture] = process.argv.slice(2)
assert(checkout && output, 'Supply the Apple checkout and output directory')
const out = resolve(output)
mkdirSync(out, { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'apple-docc-'))
const revision = fixture
  ? process.env.APPLE_FIXTURE_REVISION
  : execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
    }).trim()
assert.match(revision, /^[0-9a-f]{40}$/)
const read = (key) => JSON.parse(readFileSync('spec/' + key + '.json'))
if (!fixture) assert.equal(gitState(), '', 'Use a clean checkout')
function gitState() {
  return execFileSync('git', ['status', '--porcelain'], {
    encoding: 'utf8',
  }).trim()
}
const before = Object.fromEntries(
  [
    'versions',
    'business',
    'ade',
    'vpp',
    'business-contracts',
    'device-contracts',
    'platform',
  ].map((k) => [k, read(k)]),
)
async function get(group, slug) {
  assert.match(slug, /^[a-z0-9-]+$/i)
  const dir = join(work, group)
  mkdirSync(dir, { recursive: true })
  let doc
  if (fixture)
    doc = JSON.parse(readFileSync(join(fixture, group, slug + '.json')))
  else {
    const path =
      group === 'applebusinessapi' && slug === 'index' ? '' : '/' + slug
    const url =
      'https://developer.apple.com/tutorials/data/documentation/' +
      group +
      path +
      '.json'
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch(url, {
          redirect: 'error',
          signal: AbortSignal.timeout(25000),
        })
        if (!r.ok) throw Error('HTTP ' + r.status)
        doc = await r.json()
        break
      } catch (err) {
        if (i === 3) throw Error('Unable to read ' + url + ': ' + err.message)
        await sleep(1500 * 2 ** i)
      }
    }
  }
  writeFileSync(join(dir, slug + '.json'), JSON.stringify(doc))
  return doc
}
function links(index, include, prefix) {
  return index.topicSections
    .filter((s) => include(s.title))
    .flatMap((s) => s.identifiers.map((id) => index.references[id].url))
    .filter((url) => url.startsWith('/documentation/' + prefix + '/'))
    .map((url) => url.split('/').at(-1))
}
// Treat transport failures as failed checks, never as removal of Apple APIs.
const business = await get('applebusinessapi', 'index')
const ade = await get('devicemanagement', 'device-assignment')
const vpp = await get(
  'devicemanagement',
  'app-book-and-subscription-management',
)
const requests = []
const add = (group, slugs) => {
  for (const slug of new Set(slugs)) requests.push(() => get(group, slug))
}
add(
  'applebusinessapi',
  links(
    business,
    (t) =>
      ![
        'Authentication',
        'Objects and Data Types',
        'Type Aliases',
        'Dictionaries',
      ].includes(t),
    'applebusinessapi',
  ),
)
add('devicemanagement', [
  'account-detail',
  'client-config-71glv',
  ...links(
    ade,
    (t) =>
      [
        'Device management',
        'Profile management',
        'Account-driven enrollment service discovery',
      ].includes(t),
    'devicemanagement',
  ),
  ...links(
    vpp,
    (t) =>
      [
        'Configuration management',
        'Asset management',
        'Subscription management',
        'User management',
        'Event management',
      ].includes(t),
    'devicemanagement',
  ),
])
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (requests.length) await requests.shift()()
  }),
)

const generate = (script, ...args) =>
  execFileSync(process.execPath, ['scripts/' + script + '.mjs', ...args], {
    stdio: 'inherit',
    env: { ...process.env, APPLE_SYNC: '1' },
  })
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
let report,
  draft = false
try {
  generate('refresh-business', join(work, 'applebusinessapi'))
  generate('refresh-device', resolve(checkout), join(work, 'devicemanagement'))
  writeFileSync(
    'spec/versions.json',
    JSON.stringify(
      { ...before.versions, deviceManagement: revision },
      null,
      2,
    ) + '\n',
  )
  generate('generate')
  const after = Object.fromEntries(Object.keys(before).map((k) => [k, read(k)]))
  report = summary(before, after)
} catch {
  // No partial generated code. Open a blocked draft for changes requiring a schema/name decision.
  assert(
    !fixture && process.env.GITHUB_ACTIONS === 'true',
    'Review extraction failure',
  )
  git(
    'restore',
    '--source=HEAD',
    '--',
    'spec',
    'go',
    'ts',
    'LICENSE.apple-device-management.txt',
  )
  const hashes = {}
  for (const [name, d] of Object.entries({ business, ade, vpp }))
    hashes[name] = createHash('sha256')
      .update(JSON.stringify(d.topicSections))
      .digest('hex')
  writeFileSync(
    'spec/apple-review.json',
    JSON.stringify({ revision, hashes }, null, 2) + '\n',
  )
  draft = true
  report =
    'Schema review required. See the collection log, fix the extractor, regenerate both SDKs and remove the review marker before merging.'
}
git(
  'add',
  '-u',
  '--',
  'spec',
  'go',
  'ts',
  'LICENSE.apple-device-management.txt',
)
if (draft) git('add', '--', 'spec/apple-review.json')
const patch = git(
  'diff',
  '--cached',
  '--binary',
  '--no-ext-diff',
  '--full-index',
)
const changed = patch.length > 0
const digest = createHash('sha256').update(patch).digest('hex').slice(0, 20)
const body = [
  '## Apple API review',
  report,
  '[Apple device management source](https://github.com/apple/device-management/tree/' +
    revision +
    ')',
  'Review the generated diff and compatibility checks. Merging does not publish a release.',
].join('\n\n')
writeFileSync(join(out, 'summary.md'), body + '\n')
writeFileSync(join(out, 'changes.patch'), patch)
if (!fixture && process.env.GITHUB_OUTPUT)
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    'changed=' + changed + '\ndigest=' + digest + '\ndraft=' + draft + '\n',
  )
console.log(changed ? report : 'No Apple changes')
