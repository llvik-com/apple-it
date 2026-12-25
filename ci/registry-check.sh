#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
retry() {
  for delay in 5 10 20 30 60 60 60 60 60; do
    if "$@";then return 0;fi
    sleep "$delay"
  done
  "$@"
}
case "$1" in
  ts)
    version=$(node -p "require('./ts/package.json').version")
    cd "$tmp"
    npm init -y >/dev/null
    export npm_config_registry=https://registry.npmjs.org npm_config_prefer_online=true
    retry npm install --ignore-scripts --no-audit --no-fund --save-exact "@llvik/apple-it-ts@$version"
    node --input-type=module - "$version" <<'NODE'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {version,platform} from '@llvik/apple-it-ts'
const pkg=JSON.parse(readFileSync('node_modules/@llvik/apple-it-ts/package.json'))
assert.equal(version,process.argv[2])
for(const key of Object.keys(pkg.exports))await import(pkg.name+key.slice(1))
assert.equal(platform.identify('iPad16,2'),'iPadOS')
const device={platform:'iOS',version:'18.2',enrollment:'automated',supervised:true,accessRights:16}
assert.equal(platform.command(device,'inventory','DeviceInformation',{Queries:['OSVersion']}).CommandUUID,'inventory')
NODE
    if [[ -n "${EXPECTED_SHA512:-}" ]]; then
      got=$(node -p "require('./package-lock.json').packages['node_modules/@llvik/apple-it-ts'].integrity")
      test "$got" = "sha512-$(printf %s "$EXPECTED_SHA512" | xxd -r -p | openssl base64 -A)"
    fi
    ;;
  go)
    version=v$(node -p "require('./spec/versions.json').go")
    cd "$tmp"
    export GOPROXY=https://proxy.golang.org GOSUMDB=sum.golang.org GOMODCACHE="$tmp/mod-cache" GOFLAGS=-modcacherw
    trap 'GOTOOLCHAIN=local go clean -modcache; rm -rf "$tmp"' EXIT
    go mod init example.org/smoke
    retry go get "github.com/llvik-com/apple-it/go@$version"
    cat > main.go <<'GO'
package main
import (
  "os"
  sdk "github.com/llvik-com/apple-it/go"
  "github.com/llvik-com/apple-it/go/platform"
  "github.com/llvik-com/apple-it/go/mdm"
)
func main(){
 if "v"+sdk.Version!=os.Args[1]||platform.Identify("iPad16,2")!=platform.IPadOS{panic("unexpected SDK")}
 t:=platform.Target{Platform:platform.IOS,Version:"18.2",Enrollment:platform.Automated,Supervised:true,AccessRights:16}
 if _,err:=platform.Command(t,"inventory",mdm.CommandDeviceInformation,mdm.Dictionary{"Queries":[]string{"OSVersion"}});err!=nil{panic(err)}
}
GO
    go mod tidy
    go mod verify
    go run . "$version"
    if [[ -n "${EXPECTED_SHA512:-}" ]]; then
      archive=$(go mod download -json "github.com/llvik-com/apple-it/go@$version" | jq -r .Zip)
      echo "$EXPECTED_SHA512  $archive" | sha512sum --check --strict -
    fi
    ;;
  *) exit 1 ;;
esac
