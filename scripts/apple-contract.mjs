import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

// Hash protocol metadata, ignoring prose, generated references and key ordering.
export function recordContract(doc) {
  function normalized(x) {
    if (Array.isArray(x)) return x.map(normalized)
    if (!x || typeof x !== 'object') return x
    return Object.fromEntries(
      Object.keys(x)
        .sort()
        .filter(
          (k) =>
            ![
              'abstract',
              'content',
              'discussion',
              'title',
              'identifier',
              'preciseIdentifier',
              'inlineContent',
            ].includes(k),
        )
        .map((k) => [k, normalized(x[k])]),
    )
  }
  const rest = doc.primaryContentSections.filter((s) =>
    s.kind.startsWith('rest'),
  )
  assert(
    rest.some((s) => s.kind === 'restEndpoint'),
    'Missing endpoint',
  )
  return createHash('sha256')
    .update(JSON.stringify(normalized(rest)))
    .digest('hex')
}

// Preserve all reviewed names. A collision needs a manual naming decision.
export function reconcile(sources, slugs) {
  assert(slugs.size > 0, 'Empty Apple Business index')
  const entries = Object.entries(sources).filter(([, slug]) => slugs.has(slug))
  const used = new Set(entries.map(([name]) => name))
  const known = new Set(Object.values(sources))
  for (const slug of [...slugs].sort()) {
    if (known.has(slug)) continue
    assert.match(slug, /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/)
    const name = slug.replace(/-(.)/g, (_, c) => c.toUpperCase())
    assert(
      !used.has(name) &&
        ![
          'constructor',
          'prototype',
          'toString',
          'version',
          'operations',
          'client',
        ].includes(name),
      'Review colliding operation name',
    )
    used.add(name)
    entries.push([name, slug])
  }
  return Object.fromEntries(entries)
}
