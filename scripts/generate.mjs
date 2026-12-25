// Generate all language-specific catalogs offline from the reviewed JSON.
import { execFileSync } from 'node:child_process'
import { writeFile, mkdir, copyFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import pkg from '../ts/package.json' with { type: 'json' }
import versions from '../spec/versions.json' with { type: 'json' }
import catalog from '../spec/business.json' with { type: 'json' }
import ade from '../spec/ade.json' with { type: 'json' }
import vpp from '../spec/vpp.json' with { type: 'json' }
import types from '../spec/types.json' with { type: 'json' }
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
for (const dir of ['go', 'ts'])
  for (const f of ['LICENSE', 'LICENSE.apple-device-management.txt'])
    await copyFile(f, dir + '/' + f)
await mkdir('go/testdata', { recursive: true })
await copyFile('spec/examples.json', 'go/testdata/examples.json')
const header = '// Code generated from Apple Device Management. DO NOT EDIT.\n'
const writeGo = (path, input) =>
  writeFile('go/' + path, execFileSync('gofmt', { input: header + input }))
const writeTS = (path, input) =>
  writeFile(
    'ts/' + path + '.ts',
    execFileSync('ts/node_modules/.bin/prettier', ['--parser', 'typescript'], {
      input: header + input,
    }),
  )
const upper = (s) => s[0].toUpperCase() + s.slice(1)
const q = JSON.stringify
await writeGo(
  'version.go',
  '// Package appleit identifies the release shared by all service packages.\npackage appleit\nconst Version = ' +
    q(versions.go),
)
function api(name, entries, version = false) {
  const lines = version ? 'export const version = ' + q(pkg.version) + '\n' : ''
  return writeTS(
    name,
    lines +
      'export const operations = ' +
      q(entries) +
      ' as const\nfor(const op of Object.values(operations))Object.freeze(op)\nObject.freeze(operations)\n',
  )
}
await api('operations', catalog, true)
const lines = Object.entries(catalog)
const go =
  header +
  'package business\n// Version identifies the SDK release.\nconst Version = ' +
  JSON.stringify(versions.go) +
  '\n// Operation identifies an Apple Business API endpoint.\ntype Operation string\nconst (\n' +
  lines.map(([n]) => upper(n) + ' Operation = "' + n + '"').join('\n') +
  '\n)\nvar endpoints=map[Operation]endpoint{\n' +
  lines
    .map(
      ([n, o]) =>
        upper(n) + ':{"' + o.method + '","' + o.path + '",' + o.body + '},',
    )
    .join('\n') +
  '\n}\n'
await writeFile(
  'go/business/operations.go',
  execFileSync('gofmt', { input: go }),
)
for (const [service, catalog] of Object.entries({ ade, vpp })) {
  await api(service + '-operations', catalog)
  const entries = Object.entries(catalog)
  await writeGo(
    service + '/operations.go',
    'package ' +
      service +
      '\nimport "github.com/llvik-com/apple-it/go/internal/service"\ntype Operation string\nconst(\n' +
      entries
        .map(([name]) => upper(name) + ' Operation = ' + q(name))
        .join('\n') +
      '\n)\nvar endpoints=map[Operation]service.Endpoint{\n' +
      entries
        .map(
          ([name, e]) =>
            upper(name) +
            ':{Method:' +
            q(e.method) +
            ',Path:' +
            q(e.path) +
            ',Body:' +
            e.body +
            '},',
        )
        .join('\n') +
      '\n}',
  )
  console.log(service, entries.length)
}
for (const [mod, specs] of Object.entries(types)) {
  let out = '',
    src = 'package ' + mod + '\n'
  for (const [name, { type, values }] of Object.entries(specs)) {
    out +=
      'export const ' +
      name +
      ' = Object.freeze(' +
      q(values) +
      ' as const)\nexport type ' +
      type +
      ' = typeof ' +
      name +
      '[number]\n'
    const ids = values.map(
      (v) =>
        type.replace('Type', '') +
        (v === 'loginwindow' ? 'LegacyLoginwindow' : v)
          .replace(/^com\.apple\./, '')
          .split(/[._-]+/)
          .filter(Boolean)
          .map(upper)
          .join(''),
    )
    assert.equal(new Set(ids).size, values.length)
    src +=
      'type ' +
      type +
      ' string\nconst(\n' +
      values.map((v, i) => ids[i] + ' ' + type + ' = ' + q(v)).join('\n') +
      '\n)\n'
    src +=
      'func (t ' +
      type +
      ') Valid() bool { switch t { case ' +
      ids.join(',') +
      ':return true };return false }\n'
  }
  await mkdir('go/' + mod, { recursive: true })
  await writeGo(mod + '/catalog.go', src)
  await writeTS(mod + '-catalog', out)
}

await import('./generate-platform.mjs')
await copyFile('spec/platform-cases.json', 'go/testdata/platform-cases.json')
