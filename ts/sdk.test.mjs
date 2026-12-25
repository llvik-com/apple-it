import examples from '../spec/examples.json' with { type: 'json' }
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ade,
  apns,
  appleBusiness,
  business,
  ddm,
  mdm,
  profiles,
  vpp,
} from './dist/index.js'

for (const [name, mod, host, credential, count] of [
  ['business', business, 'api-business.apple.com', 'Bearer token', 67],
  ['ade', ade, 'mdmenrollment.apple.com', 'session', 15],
  ['vpp', vpp, 'vpp.itunes.apple.com', 'Bearer token', 22],
]) {
  test(name + ' sends each operation only to its own host', async () => {
    const seen = []
    const transport = async (url, req) => {
      const { method, path, body } = seen.at(-1)
      assert.equal(url.origin, 'https://' + host)
      assert.equal(url.pathname, path.replace('{id}', 'abc'))
      assert.equal(url.searchParams.get('cursor'), '+/=')
      assert.equal(req.redirect, 'manual')
      assert.equal(req.method, method)
      assert.equal(!!req.body, body)
      assert.equal(
        req.headers[name === 'ade' ? 'x-adm-auth-session' : 'authorization'],
        credential,
      )
      assert.equal(
        req.headers[name === 'ade' ? 'authorization' : 'x-adm-auth-session'],
        undefined,
      )
      return Response.json({ data: [] })
    }
    const client =
      name === 'business'
        ? appleBusiness('token', transport)
        : mod.client(name === 'ade' ? 'session' : 'token', transport)
    for (const [op, e] of Object.entries(mod.operations)) {
      seen.push(e)
      await client(op, {
        query: { cursor: '+/=' },
        ...(e.path.includes('{id}') && { id: 'abc' }),
        ...(e.body && { body: {} }),
      })
    }
    assert.equal(seen.length, count)
    await assert.rejects(client('constructor', {}))
    await assert.rejects(client('https://example.invalid', {}))
  })
}
test('isolate ADE credentials and reject a redirect', async () => {
  const token = await ade.session('OAuth signature', async (url, init) => {
    assert.equal(url.href, 'https://mdmenrollment.apple.com/session')
    assert.equal(init.headers.authorization, 'OAuth signature')
    return Response.json({ auth_session_token: 'short-lived' })
  })
  const client = ade.client(token, async (_, init) => {
    assert.equal(init.headers['x-adm-auth-session'], 'short-lived')
    assert.equal(init.redirect, 'manual')
    return Response.redirect('https://example.invalid/', 307)
  })
  await assert.rejects(client('getAccount', {}), { status: 307 })
  await assert.rejects(client('assignProfile', {}), TypeError)
  await assert.rejects(client('fetchProfile', { body: {} }), TypeError)
  await assert.rejects(
    vpp.client(
      'abc',
      async () => new Response('x'.repeat(8 * 1024 * 1024 + 1)),
    )('getAssets', {}),
    { status: 502 },
  )
})
test('send MDM wake with a caller-bound transport', async () => {
  const wake = {
    topic: 'com.apple.mgmt.External.example',
    deviceToken: 'aabb',
    pushMagic: 'wake',
  }
  const id = await apns.wake(wake, async (url, init) => {
    assert.equal(url.href, 'https://api.push.apple.com/3/device/aabb')
    assert.equal(init.headers['apns-topic'], wake.topic)
    assert.equal(init.headers['apns-push-type'], 'mdm')
    assert.equal(init.redirect, 'manual')
    assert.deepEqual(JSON.parse(init.body), examples.wake)
    return new Response(null, { headers: { 'apns-id': 'ok' } })
  })
  assert.equal(id, 'ok')
  await assert.rejects(
    apns.wake({ ...wake, deviceToken: '../other' }, assert.fail),
    TypeError,
  )
})
test('construct MDM commands and correlate receipts', () => {
  assert.deepEqual(
    mdm.command('inventory-1', 'DeviceInformation', {
      Queries: ['SerialNumber', 'OSVersion'],
    }),
    examples.command,
  )
  for (const type of mdm.commands)
    assert.equal(mdm.command('id', type).Command.RequestType, type)
  for (const type of mdm.checkIns)
    assert.equal(mdm.checkIn({ MessageType: type }), type)
  assert.throws(() =>
    mdm.command('id', 'DeviceInformation', { RequestType: 'EraseDevice' }),
  )
  assert.equal(
    mdm.result({ CommandUUID: 'id', Status: 'NotNow' }, 'id'),
    'NotNow',
  )
  assert.throws(() =>
    mdm.result({ CommandUUID: 'other', Status: 'Acknowledged' }, 'id'),
  )
})
test('maintain profile identities', () => {
  const id = {
    uuid: '3713E48A-DB4F-4AC9-A68C-C74F27424570',
    identifier: 'example.network',
  }
  const child = {
    uuid: '0B265591-9A5D-42A5-88E1-0C96C48FC1CB',
    identifier: 'example.network.wifi',
  }
  const wi = profiles.payload('com.apple.wifi.managed', child, {
    SSID_STR: 'Lab',
    PayloadType: 'bad',
  })
  assert.equal(
    profiles.profile(id, [wi]).PayloadContent[0].PayloadType,
    'com.apple.wifi.managed',
  )
  assert.throws(() => profiles.profile(id, [wi, wi]))
})
test('synchronize declarations and parse status reports', () => {
  const sub = ddm.statusSubscription('os', 's1', [
    'device.operating-system.version',
  ])
  const act = ddm.activation('activate', 'a1', ['os'])
  const items = [sub, act]
  const manifest = ddm.manifest('revision', items)
  assert.deepEqual(manifest, examples.manifest)
  assert.deepEqual(manifest.Declarations.Configurations, [
    { Identifier: 'os', ServerToken: 's1' },
  ])
  assert.deepEqual(manifest.Declarations.Assets, [])
  assert.equal(
    ddm.tokens('revision', new Date(0)).SyncTokens.DeclarationsToken,
    manifest.DeclarationsToken,
  )
  assert.equal(ddm.lookup('declaration/configuration/os', items), sub)
  assert.equal(ddm.lookup('declaration/asset/os', items), undefined)
  assert.throws(() => ddm.manifest('revision', [act, act]))
  const report = { StatusItems: { device: {} }, Errors: [] }
  assert.deepEqual(
    ddm.statusReport(new TextEncoder().encode(JSON.stringify(report))),
    report,
  )
  assert.throws(() => ddm.statusReport(new Uint8Array()))
})
