import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reconcile, recordContract } from '../scripts/apple-contract.mjs'
import { summary } from './report.mjs'

test('preserve public names, discover additions and report removals', () => {
  const got = reconcile(
    { listDevices: 'get-org-devices', old: 'retired' },
    new Set(['get-org-devices', 'list-new']),
  )
  assert.deepEqual(got, { listDevices: 'get-org-devices', listNew: 'list-new' })
  assert.throws(() =>
    reconcile({ listNew: 'kept' }, new Set(['kept', 'list-new'])),
  )
  assert.throws(() => reconcile({}, new Set()))
})
test('contract fingerprint ignores prose but detects parameters', () => {
  const doc = (content, required) => ({
    primaryContentSections: [
      { kind: 'restEndpoint', tokens: [{ text: 'GET' }] },
      { kind: 'restParameters', items: [{ name: 'id', content, required }] },
    ],
  })
  assert.equal(recordContract(doc('a', true)), recordContract(doc('b', true)))
  assert.notEqual(
    recordContract(doc('a', true)),
    recordContract(doc('a', false)),
  )
})
test('rule renumbering does not cause false positives', () => {
  const snapshot = (id, min) => ({
    versions: { deviceManagement: 'abc' },
    business: {},
    ade: {},
    vpp: {},
    'business-contracts': {},
    'device-contracts': {},
    platform: {
      rules: { [id]: { minimum: min } },
      catalog: { command: { Lock: { platforms: { iOS: id } } } },
    },
  })
  assert.match(summary(snapshot(1, '12'), snapshot(2, '12')), /No changes/)
  assert.match(
    summary(snapshot(1, '12'), snapshot(2, '13')),
    /command changed.*Lock/,
  )
})
