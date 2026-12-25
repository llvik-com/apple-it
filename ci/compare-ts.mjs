import ts from '../ts/node_modules/typescript/lib/typescript.js'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const original = process.argv[2]
const pkg = (dir) => JSON.parse(readFileSync(resolve(dir, 'package.json')))
const prev = pkg(original),
  next = pkg('ts')
const pairs = Object.keys(prev.exports).map((name) => {
  assert(Object.hasOwn(next.exports, name), 'Removed subpath ' + name)
  return [
    resolve(original, prev.exports[name].types),
    resolve('ts', next.exports[name].types),
  ]
})
const program = ts.createProgram(pairs.flat(), {
  strict: true,
  module: ts.ModuleKind.NodeNext,
  target: ts.ScriptTarget.ES2022,
  skipLibCheck: false,
  noEmit: true,
})
const checker = program.getTypeChecker()
const diagnostics = ts.getPreEmitDiagnostics(program)
if (diagnostics.length)
  throw Error(
    ts.formatDiagnostics(diagnostics, {
      getCurrentDirectory: () => process.cwd(),
      getNewLine: () => '\n',
      getCanonicalFileName: (s) => s,
    }),
  )
function symbols(path) {
  const mod = checker.getSymbolAtLocation(program.getSourceFile(path))
  return new Map(
    checker
      .getExportsOfModule(mod)
      .map((s) => [
        s.name,
        s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s,
      ]),
  )
}
const issues = new Set()
for (const [a, b] of pairs) {
  const current = symbols(b)
  for (const [name, old] of symbols(a)) {
    const now = current.get(name)
    const label = b.split('/').at(-1) + ' ' + name
    if (!now) {
      issues.add(label + ' removed')
      continue
    }
    const signature = (s) => s.declarations?.map((d) => d.getText()).join('\n')
    if (old.flags & ts.SymbolFlags.Type && signature(old) !== signature(now)) {
      if (
        !(now.flags & ts.SymbolFlags.Type) ||
        !checker.isTypeAssignableTo(
          checker.getDeclaredTypeOfSymbol(old),
          checker.getDeclaredTypeOfSymbol(now),
        )
      )
        issues.add(label + ' no longer accepts previous types')
    }
    // Namespaces are checked at their subpaths. Literal version numbers change on every release.
    if (
      old.flags & ts.SymbolFlags.Value &&
      !(old.flags & ts.SymbolFlags.Module)
    ) {
      const from = checker.getTypeOfSymbol(old),
        to = checker.getTypeOfSymbol(now)
      if (name === 'version' && to.isStringLiteral()) continue
      if (checker.isTupleType(from) && checker.isTupleType(to)) {
        const values = new Set(
          checker.getTypeArguments(to).map((t) => checker.typeToString(t)),
        )
        if (
          checker
            .getTypeArguments(from)
            .some((t) => !values.has(checker.typeToString(t)))
        )
          issues.add(label + ' removed identifiers')
      } else if (
        !(now.flags & ts.SymbolFlags.Value) ||
        !checker.isTypeAssignableTo(to, from)
      )
        issues.add(label + ' incompatible value or call signature')
    }
  }
}
if (issues.size) throw Error([...issues].join('\n'))
console.log('Compatible TypeScript subpaths:', pairs.length)
