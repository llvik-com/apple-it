// Run after building TypeScript. Neither SDK uses the network for these checks.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { check } from '../ts/dist/platform.js'
import snapshot from '../spec/platform.json' with { type: 'json' }
import enrollment from '../spec/enrollment.json' with { type: 'json' }

const items = Object.entries(snapshot.catalog).flatMap(([kind, group]) =>
  Object.keys(group).map((id) => [kind, id]),
)
const targets = []
for (const [platform, methods] of Object.entries(enrollment)) {
  for (const [enrollment, minimum] of Object.entries(methods)) {
    const base = {
      platform,
      enrollment,
      supervised:
        enrollment === 'automated' ||
        (platform === 'macOS' && enrollment !== 'accountUser'),
      accessRights: 8191,
    }
    if (platform === 'watchOS')
      base.pairedIPhone = { version: '17', managed: true, supervised: true }
    for (const version of new Set([
      minimum,
      '15.0',
      '17.1.2',
      '18.0',
      '26',
      '27',
    ])) {
      const t = { ...base, version }
      targets.push(
        t,
        { ...t, accessRights: 0 },
        { ...t, accessRights: 16 },
        { ...t, supervised: false },
      )
      if (platform === 'macOS')
        targets.push({ ...t, channel: 'user' }, { ...t, userApproved: true })
      if (platform === 'iPadOS' && enrollment === 'automated')
        targets.push(
          { ...t, sharedIPad: true },
          { ...t, sharedIPad: true, channel: 'user' },
        )
    }
  }
}
const actual = execFileSync('go', ['run', '../scripts/parity/main.go'], {
  cwd: fileURLToPath(new URL('../go', import.meta.url)),
  input: JSON.stringify({ items, targets }),
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
})
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
assert.equal(actual.length, items.length * targets.length)
let i = 0
for (const t of targets)
  for (const [kind, id] of items) {
    const code = check(t, kind, id)
    assert.equal(actual[i++], code, JSON.stringify({ t, kind, id }))
  }
console.log(
  'TS/Go parity:',
  items.length,
  'identifiers ×',
  targets.length,
  'targets =',
  i,
  'checks',
)
