import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'apple-it-workerd-'))
try {
  await build({
    bundle: true,
    format: 'esm',
    target: 'es2022',
    outfile: join(dir, 'worker.js'),
    stdin: {
      resolveDir: process.cwd(),
      contents: `
 import {platform,mdm} from './ts/dist/index.js'
 export default {async test(){
   const t={platform:'iOS',version:'18.2',enrollment:'automated',supervised:true,accessRights:16}
   const command=platform.command(t,'test','DeviceInformation',{Queries:['OSVersion']})
   if(mdm.parseMdmMessage(new TextEncoder().encode(mdm.encodePlist(command)),1048576).CommandUUID!=='test') throw Error('plist round-trip')
   if(platform.check(t,'query','WiFiMAC')!=='accessRights') throw Error('query rights')
   if(platform.identify('iPad16,2')!=='iPadOS') throw Error('platform detection')
 }}
 `,
    },
  })
  writeFileSync(
    join(dir, 'test.capnp'),
    `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (services = [(name = "sdk", worker = (compatibilityDate = "2025-09-01", modules = [(name="worker.js", esModule = embed "worker.js")]))]);`,
  )
  execFileSync(
    'ci/node_modules/.bin/workerd',
    ['test', join(dir, 'test.capnp')],
    { stdio: 'inherit' },
  )
} finally {
  rmSync(dir, { recursive: true, force: true })
}
