export function summary(before, after) {
  const lines = []
  for (const name of [
    'business',
    'ade',
    'vpp',
    'business-contracts',
    'device-contracts',
    ...Object.keys(after.platform.catalog),
  ]) {
    const values = (snapshot) => {
      if (snapshot[name]) return snapshot[name]
      const { rules, catalog } = snapshot.platform
      return Object.fromEntries(
        Object.entries(catalog[name] ?? {}).map(([id, item]) => [
          id,
          JSON.stringify(item, (key, value) =>
            key === 'platforms'
              ? Object.fromEntries(
                  Object.entries(value).map(([os, i]) => [os, rules[i]]),
                )
              : value,
          ),
        ]),
      )
    }
    const a = values(before),
      b = values(after)
    const keys = Object.keys(b)
    const changes = [
      ['added', keys.filter((k) => !Object.hasOwn(a, k))],
      ['removed', Object.keys(a).filter((k) => !Object.hasOwn(b, k))],
      [
        'changed',
        keys.filter(
          (k) =>
            Object.hasOwn(a, k) &&
            JSON.stringify(a[k]) !== JSON.stringify(b[k]),
        ),
      ],
    ]
    for (const [label, ids] of changes)
      if (ids.length) {
        const first = ids
          .slice(0, 15)
          .map((n) => n.replace(/[^A-Za-z0-9_.-]/g, ''))
          .join(', ')
        lines.push(
          '- ' +
            name +
            ' ' +
            label +
            ' (' +
            ids.length +
            ') — ' +
            first +
            (ids.length > 15 ? ' …' : ''),
        )
      }
  }
  if (before.versions.deviceManagement !== after.versions.deviceManagement)
    lines.push(
      '- Apple device management revision ' +
        before.versions.deviceManagement.slice(0, 10) +
        ' → ' +
        after.versions.deviceManagement.slice(0, 10),
    )
  return (
    lines.join('\n') ||
    'No changes to the tracked identifiers or endpoint contracts.'
  )
}
