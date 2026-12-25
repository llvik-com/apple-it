import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { platform as p } from './dist/index.js'
import * as direct from './dist/platform.js'
const read = (name) =>
  JSON.parse(
    readFileSync(new URL('../spec/' + name + '.json', import.meta.url), 'utf8'),
  )
const { targets, checks, identify } = read('platform-cases')
const { catalog } = read('platform')
const identity = {
  identifier: 'org.example.profile',
  uuid: '79f00115-c20d-421a-ba68-20fe457bdce1',
}
test('recognize reported platforms and reject ambiguous and unknown devices', () => {
  assert.equal(p, direct)
  for (const [hints, want] of identify)
    assert.equal(p.identify(...hints) ?? '', want)
  for (const n of [0, 2, 128, 8192, -1, 1.5, NaN])
    assert.equal(p.validAccessRights(n), false)
  for (const n of [1, 3, 192, 8191]) assert.equal(p.validAccessRights(n), true)
})
test('shared positive and negative platform fixtures', () => {
  for (const [target, patch, kind, id, fields, want] of checks) {
    assert.equal(
      p.validate({ ...targets[target], ...patch }, kind, id, fields),
      want,
      JSON.stringify([target, patch, id, fields]),
    )
  }
})
test('the catalog is defensive and is complete for every OS', () => {
  const rule = p.lookup('macOS', 'command', 'ScheduleOSUpdate')
  assert.equal(rule.deprecated, '26.0')
  assert.equal(rule.removed, '27.0')
  rule.channels.length = 0
  assert.equal(p.check(targets.mac, 'command', 'ScheduleOSUpdate'), 'ok')
  assert.equal(
    p.lookup('iPadOS', 'command', 'DeviceInformation').minimum,
    '13.1',
  )
  assert.equal(p.check(targets.phone, 'command', 'constructor'), 'unsupported')
  assert.equal(
    p.check(
      { ...targets.phone, platform: '__proto__' },
      'command',
      'DeviceLock',
    ),
    'platform',
  )
  assert.equal(
    p.validate(targets.phone, 'command', 'DeviceLock', { constructor: 1 }),
    'unknownField',
  )
  for (const os of Object.keys(read('enrollment'))) {
    for (const [kind, items] of Object.entries(catalog))
      for (const [id, item] of Object.entries(items)) {
        assert.equal(!!p.lookup(os, kind, id), !!item.platforms[os])
      }
  }
})
for (const t of Object.values(targets).filter(
  (t) => t.enrollment === 'automated' && !t.sharedIPad,
)) {
  test(
    t.platform + ' device command, check-in, profile and declaration',
    () => {
      const cmd = p.command(t, 'inventory', 'DeviceInformation', {
        Queries: ['OSVersion', 'SerialNumber'],
      })
      assert.equal(cmd.Command.RequestType, 'DeviceInformation')
      assert.equal(p.check(t, 'checkIn', 'Authenticate'), 'ok')
      assert.equal(
        p.payload(t, 'com.apple.security.root', identity, {
          PayloadContent: new Uint8Array([1]),
        }).PayloadType,
        'com.apple.security.root',
      )
      const status = p.declaration(
        t,
        'com.apple.configuration.management.status-subscriptions',
        'os',
        's1',
        { StatusItems: [{ Name: 'device.operating-system.version' }] },
      )
      assert.equal(status.Identifier, 'os')
      assert.throws(
        () =>
          p.command(t, 'inventory', 'DeviceInformation', {
            Queries: ['unknown'],
          }),
        /unsupported/,
      )
      assert.throws(
        () =>
          p.payload(t, 'com.apple.security.root', identity, {
            PayloadContent: 'wrong',
          }),
        /invalidField/,
      )
      assert.throws(
        () =>
          p.declaration(
            t,
            'com.apple.configuration.management.status-subscriptions',
            'os',
            's1',
            { StatusItems: [{ Name: 'unknown' }] },
          ),
        /unsupported/,
      )
    },
  )
}
