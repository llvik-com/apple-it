import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import ts from '../ts/node_modules/typescript/lib/typescript.js'
import { summary } from './report.mjs'

const read = (p) => readFileSync(p, 'utf8')
const spec = (k) => JSON.parse(read('spec/' + k + '.json'))
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const repo = 'https://github.com/llvik-com/apple-it'
const { rules, catalog } = spec('platform')
const platforms = Object.keys(spec('enrollment'))
const pkg = JSON.parse(read('ts/package.json'))
const pages = {
  index: 'Get started',
  platforms: 'Platform matrix',
  services: 'API operations',
  typescript: 'TypeScript',
  go: 'Go',
  changes: 'Changes',
}
const anchor = (s) => s.replace(/[^a-zA-Z0-9_.-]/g, '-')
const example = (lang) =>
  '<pre>' +
  escape(
    read(lang + '/README.md')
      .split('```' + lang + '\n')[1]
      .split('```')[0],
  ) +
  '</pre>'
mkdirSync('site', { recursive: true })
function page(key, title, intro, content) {
  const nav = Object.entries(pages)
    .map(
      ([p, label]) =>
        `<a href="./${p}.html" ${p === key ? 'aria-current="page"' : ''}>${label}</a>`,
    )
    .join('')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · Apple IT</title>
 <style>
 *{box-sizing:border-box}body{margin:0;background:white;color:#18191c;font:16px/1.55 system-ui,sans-serif}header,main,footer{max-width:1180px;margin:auto;padding:0 26px}header{padding-top:26px}header div,nav,.toolbar{display:flex;align-items:center;gap:20px;flex-wrap:wrap}header div{justify-content:space-between}a{color:#094daf;text-underline-offset:4px}header a,nav a{text-decoration:none;color:#535b67}strong a{font-size:22px;letter-spacing:-.04em;color:#141619}nav{border-bottom:1px solid #dce0e8;gap:8px 24px;margin-top:18px}nav a{padding:9px 0;font-size:14px}nav a[aria-current]{color:#0049b1;box-shadow:inset 0 -2px}h1{font-size:clamp(34px,5vw,56px);letter-spacing:-.05em;line-height:1.08;margin:52px 0 15px}h2{font-size:24px;letter-spacing:-.03em;margin:40px 0 12px}h3{font-size:17px}p{max-width:780px}main>p:first-of-type{font-size:18px;color:#535b67;margin-bottom:32px}pre,code{font:14px/1.65 ui-monospace,monospace}pre{background:#f6f8fb;padding:20px;overflow:auto}summary{cursor:pointer;font-weight:600}details{border-top:1px solid #dde2e9;padding:12px 0;overflow-wrap:anywhere}small,footer{color:#606774;font-size:14px}footer{margin:60px auto 30px;border-top:1px solid #dde2e9;padding-top:20px}.toolbar{margin:20px 0;gap:10px}input,select{border:1px solid #a8b2c2;background:white;color:#151b24;padding:11px 14px;font:inherit;max-width:100%}input{flex:1;min-width:170px}.scroll{overflow:auto}table{width:100%;font-size:14px;border-collapse:collapse;text-align:left;white-space:nowrap}td,th{padding:10px;border-bottom:1px solid #e0e4ea}th{background:#f5f7fa}td:first-child{max-width:360px;white-space:normal;overflow-wrap:anywhere;font-weight:500}td small{display:block;font-size:12px}td a{text-decoration:none}td a:hover{text-decoration:underline}a:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #005fc5}section{scroll-margin-top:12px}section[hidden],tr[hidden]{display:none}
 </style></head><body><header><div><strong><a href="./">Apple IT</a></strong><a href="${repo}">GitHub ↗</a></div><nav>${nav}</nav></header><main><h1>${title}</h1><p>${intro}</p>${content}</main><footer>Llvik · MIT · Independent SDK · <a href="${repo}/commit/${git('rev-parse', 'HEAD')}">Source ${git('rev-parse', '--short', 'HEAD')}</a></footer>
 <script>
 const q=document.getElementById('filter'),os=document.getElementById('os')
 function filter(){let n=0;document.querySelectorAll('tr[data-name]').forEach(row=>{
 const matches=row.dataset.name.includes(q.value.trim().toLowerCase())&&(!os||!os.value||row.dataset.os.split(' ').includes(os.value))
 row.hidden=!matches;if(matches)n++
 });document.querySelectorAll('section').forEach(s=>s.hidden=!s.querySelector('tr[data-name]:not([hidden])'))
 document.getElementById('count').textContent=n+' results'}
 if(q){q.oninput=filter;if(os)os.onchange=filter;filter()}
 </script></body></html>`
  writeFileSync('site/' + key + '.html', html)
}
const filters = (os) =>
  `<div class="toolbar"><input id="filter" type="search" aria-label="Search" placeholder="Search by name or path">${os ? '<select id="os" aria-label="Filter by platform"><option value="">All platforms</option>' + platforms.map((os) => '<option>' + os + '</option>').join('') + '</select>' : ''}<small id="count" aria-live="polite"></small></div>`
function table(title, heads, rows) {
  return `<section><h2>${escape(title)}</h2><div class="scroll"><table><thead><tr>${heads.map((h) => '<th>' + escape(h) + '</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div></section>`
}
const row = (label, cells, os = []) =>
  `<tr data-name="${escape(label.toLowerCase())}" data-os="${os.join(' ')}">${cells.map((c) => '<td>' + c + '</td>').join('')}</tr>`
page(
  'index',
  'Apple device management',
  'Build a management service in TypeScript or Go for iPhone, iPad, Mac, Apple TV, Apple Watch and Apple Vision Pro.',
  `<p>Start with an authenticated device record. These examples validate a request locally. They send no commands and require no credentials.</p><h2>TypeScript</h2><pre>npm install @llvik/apple-it-ts</pre>${example('ts')}<h2>Go</h2><pre>go get github.com/llvik-com/apple-it/go@latest</pre>${example('go')}<p><a href="${repo}/blob/main/PLATFORMS.md">Enrollment guide</a> · <a href="./platforms.html">Check a command</a></p>`,
)
const labels = {
  command: 'MDM commands',
  payload: 'Configuration payloads',
  checkIn: 'Check-in messages',
  declaration: 'DDM declarations',
  status: 'Status subscriptions',
  query: 'Device information queries',
  setting: 'Settings',
}
page(
  'platforms',
  'Platform matrix',
  'Each cell gives the minimum OS version. A dash indicates no support in this catalog. Check the authenticated device state with the SDK before delivery.',
  `<p><a href="${repo}/blob/main/PLATFORMS.md">Enrollment and access rights</a> · <a href="https://github.com/apple/device-management/tree/${spec('versions').deviceManagement}">Apple schema</a></p>` +
    filters(true) +
    Object.entries(catalog)
      .map(([kind, items]) =>
        table(
          labels[kind],
          ['Identifier', ...platforms],
          Object.entries(items).map(([id, item]) =>
            row(
              id + ' ' + labels[kind],
              [
                escape(id),
                ...platforms.map((os) => {
                  const rule = rules[item.platforms[os]]
                  if (!rule) return '—'
                  const notes = [
                    rule.supervised && 'Supervised',
                    rule.automated && 'ADE',
                    rule.sharedOnly && 'Shared iPad',
                    rule.accessRights && 'Rights ' + rule.accessRights,
                    rule.deprecated && 'Deprecated ' + rule.deprecated,
                    rule.removed && 'Removed ' + rule.removed,
                  ]
                  return (
                    escape(rule.minimum) +
                    notes
                      .filter(Boolean)
                      .map((n) => '<small>' + escape(n) + '</small>')
                      .join('')
                  )
                }),
              ],
              Object.keys(item.platforms),
            ),
          ),
        ),
      )
      .join(''),
)
page(
  'services',
  'API operations',
  'Find the SDK operation name, HTTP method, request path and request body requirement.',
  filters(false) +
    Object.entries({
      business: 'Apple Business API',
      ade: 'Automated Device Enrollment',
      vpp: 'Apps and Books',
    })
      .map(([k, label]) =>
        table(
          label,
          ['Name', 'Method', 'Path', 'Body'],
          Object.entries(spec(k)).map(([n, e]) =>
            row([label, n, e.method, e.path].join(' '), [
              escape(n),
              escape(e.method),
              '<code>' + escape(e.path) + '</code>',
              e.body ? 'JSON' : '—',
            ]),
          ),
        ),
      )
      .join(''),
)
const files = Object.values(pkg.exports).map(
  (p) => 'ts/' + p.types.replace('./', ''),
)
const program = ts.createProgram(files, {
  module: ts.ModuleKind.NodeNext,
  target: ts.ScriptTarget.ES2022,
})
const checker = program.getTypeChecker()
const details = (name, text) =>
  '<details id="' +
  anchor(name) +
  '"><summary>' +
  escape(name) +
  '</summary><pre>' +
  escape(text) +
  '</pre></details>'
page(
  'typescript',
  'TypeScript reference',
  'ES modules and declarations for every public entry point. Expand an export to inspect its signature.',
  files
    .map((file, i) => {
      const label = Object.keys(pkg.exports)[i].replace('.', pkg.name)
      const symbols = checker.getExportsOfModule(
        checker.getSymbolAtLocation(program.getSourceFile(file)),
      )
      return (
        '<h2>' +
        escape(label) +
        '</h2>' +
        symbols
          .map((s) => {
            const value =
              s.flags & ts.SymbolFlags.Alias &&
              !(s.flags & ts.SymbolFlags.Namespace)
                ? checker.getAliasedSymbol(s)
                : s
            const text =
              value.declarations
                ?.map((d) =>
                  ts.isSourceFile(d)
                    ? 'See the matching subpath below.'
                    : d.getText(),
                )
                .join('\n') || s.name
            return details(label + ' · ' + s.name, text)
          })
          .join('')
      )
    })
    .join(''),
)
page(
  'go',
  'Go reference',
  'Exported Go types, functions and constants, generated from the module source.',
  ['.', 'ade', 'apns', 'business', 'ddm', 'mdm', 'platform', 'profiles', 'vpp']
    .map((p) =>
      details(
        p === '.' ? 'appleit' : p,
        execFileSync('go', ['doc', '-all', '.'], {
          cwd: 'go/' + p,
          encoding: 'utf8',
          maxBuffer: 4 * 1024 * 1024,
        }),
      ),
    )
    .join(''),
)
const tags = git('tag', '--merged', 'HEAD', '--sort=-version:refname')
  .split('\n')
  .filter((t) => /^(ts|go)\/v\d+\.\d+\.\d+$/.test(t))
const history = git(
  'log',
  '--format=%H',
  '-20',
  '--',
  'spec/versions.json',
  'spec/platform.json',
  'spec/business.json',
  'spec/device-contracts.json',
  'spec/business-contracts.json',
  'spec/ade.json',
  'spec/vpp.json',
)
  .split('\n')
  .filter(Boolean)
function snapshot(ref) {
  return Object.fromEntries(
    [
      'versions',
      'business',
      'ade',
      'vpp',
      'business-contracts',
      'device-contracts',
      'platform',
    ].map((k) => {
      let value = {}
      try {
        value = JSON.parse(
          execFileSync('git', ['show', ref + ':spec/' + k + '.json'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            maxBuffer: 8 * 1024 * 1024,
          }),
        )
      } catch {
        if (k === 'platform') value = { catalog: {} }
      }
      return [k, value]
    }),
  )
}
page(
  'changes',
  'Changes',
  'SDK versions and the history of reviewed Apple definitions on the main branch.',
  '<h2>SDK tags</h2>' +
    tags
      .map(
        (t) =>
          '<p><a href="' +
          repo +
          '/tree/' +
          t +
          '">' +
          t +
          '</a> · ' +
          escape(git('log', '-1', '--format=%cs %s', t)) +
          '</p>',
      )
      .join('') +
    '<h2>Apple definitions</h2>' +
    history
      .map((sha, i) =>
        details(
          git('log', '-1', '--format=%cs %h %s', sha),
          history[i + 1]
            ? summary(snapshot(history[i + 1]), snapshot(sha))
            : 'Initial catalog',
        ),
      )
      .join(''),
)
