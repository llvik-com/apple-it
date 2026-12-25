import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ade, apns, profiles, mdm, ddm } from './dist/index.js'
const token = {
  consumer_key: 'key',
  consumer_secret: 'secret&',
  access_token: 'access',
  access_secret: 'secret!*',
}
const uuid = '0B265591-9A5D-42A5-88E1-0C96C48FC1CB'
const second = '3713E48A-DB4F-4AC9-A68C-C74F27424570'
const bytes = (s) => new TextEncoder().encode(s)
test('ADE signs a session, refreshes once on 401, checks the lease and rotates sessions', async () => {
  const parsed = ade.parseToken(
    'Content-Type: text/plain\r\n\r\n' + JSON.stringify(token),
  )
  let sessions = 0,
    guards = 0
  const used = []
  const send = ade.connection(parsed, {
    beforePost: async () => {
      guards++
    },
    fetcher: async (url, req) => {
      assert.equal(req.redirect, 'manual')
      const path = new URL(url).pathname
      if (path === '/session') {
        assert.match(
          req.headers.authorization,
          /^OAuth realm="ADM", .*oauth_signature="/,
        )
        assert.ok(!req.headers.authorization.includes(token.consumer_secret))
        return Response.json({ auth_session_token: 's' + ++sessions })
      }
      assert.equal(path, '/server/devices')
      assert.equal(req.headers.authorization, undefined)
      used.push(req.headers['x-adm-auth-session'])
      if (used.length === 1) return new Response(null, { status: 401 })
      return Response.json(
        { devices: [] },
        { headers: { 'x-adm-auth-session': 'rotated' } },
      )
    },
  })
  for (let i = 0; i < 2; i++) await send('fetchDevices', { limit: 1 })
  assert.deepEqual(used, ['s1', 's2', 'rotated'])
  assert.equal(guards, 3)
  await assert.rejects(send('disownDevices', {}), {
    code: 'ade_request_rejected',
  })
  assert.throws(
    () =>
      ade.parseToken({ ...token, access_token_expiry: '2020-01-01T00:00:00Z' }),
    { code: 'ade_expired_token' },
  )
  const denied = ade.connection(token, {
    fetcher: async () => Response.redirect('https://example.invalid/', 307),
  })
  await assert.rejects(denied('getAccount'), { code: 'ade_unavailable' })
})
test('APNs preserves the request ID, provider timing and rejected-token semantics', async () => {
  const message = {
    id: uuid,
    topic: 'com.apple.mgmt.External.example',
    deviceToken: 'aa',
    pushMagic: 'wake',
  }
  const outcome = await apns.deliver(message, async (_, init) => {
    assert.equal(init.headers['apns-id'], uuid)
    return Response.json(
      { timestamp: 123, reason: 'Unregistered' },
      { status: 410 },
    )
  })
  assert.equal(outcome.invalidatedAtMs, 123)
  assert.equal(outcome.invalidate, true)
  const retry = await apns.classifyResponse(
    new Response(null, { status: 503, headers: { 'retry-after': '2400' } }),
    1,
  )
  assert.equal(retry.delay, 2400)
  await assert.rejects(
    apns.deliver({ ...message, topic: 'test-topic' }, assert.fail),
    apns.InvalidWake,
  )
})
test('plist round trip, duplicate key rejection, credentials and unsigned profiles', () => {
  const command = mdm.encodeCommand('receipt', {
    RequestType: 'InstallProfile',
    Payload: new Uint8Array([1, 2, 3]),
  })
  assert.deepEqual(
    mdm.parseMdmMessage(bytes(command)).Command.Payload,
    new Uint8Array([1, 2, 3]),
  )
  assert.throws(() =>
    mdm.parseMdmMessage(
      bytes(
        '<plist><dict><key>a</key><true/><key>a</key><false/></dict></plist>',
      ),
    ),
  )
  const wifi = profiles.payload(
    'com.apple.wifi.managed',
    { identifier: 'org.example.wifi', uuid },
    { SSID_STR: 'test' },
  )
  const root = { identifier: 'org.example.profile', uuid: second }
  const profile = profiles.profile(root, [wifi])
  const data = bytes(mdm.encodePlist(profile))
  assert.equal(
    profiles.parseConfigurationProfile(data).profileUuid,
    second.toLowerCase(),
  )
  const channel = profiles.mdmPayload(
    { identifier: 'org.example.mdm', uuid },
    {
      identityUUID: second,
      name: 'Device',
      serverURL: 'https://example.test/mdm',
      checkInURL: 'https://example.test/checkin',
      topic: 'com.apple.mgmt.External.example',
      accessRights: 1,
    },
  )
  assert.equal(
    profiles.parseConfigurationProfile(
      bytes(mdm.encodePlist(profiles.profile(root, [channel]))),
    ),
    null,
  )
})
test('typed declarations round trip and validate report shape', () => {
  const body = ddm.softwareUpdateBody(
    'os',
    '15',
    'build',
    '2027-01-01T00:00:00',
  )
  const doc = ddm.declaration(body.Type, body.Identifier, 'token', body.Payload)
  const path = 'declaration/configuration/os'
  assert.ok(ddm.isDeclarationEndpoint(path))
  assert.equal(ddm.lookup(path, [doc]), doc)
  assert.deepEqual(ddm.descriptors([doc]).Configurations, [
    { Identifier: 'os', ServerToken: 'token' },
  ])
  assert.throws(() =>
    ddm.statusReport(
      bytes('{"StatusItems":{},"Errors":[],"FullReport":"bad"}'),
    ),
  )
})
