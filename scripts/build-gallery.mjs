// plugin/src/gallery.json: every character the Customize panel offers. Upstream's own starters and
// gallery come from the vendored copy; ours live in gallery/ as {definition, color}.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { galleryColors, knownDefinitions } from '../src/offline.mjs'
import { validateStrict } from '../src/validate.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const colors = galleryColors()
const out = [...knownDefinitions().values()].map(definition => ({ group: 'original', color: colors[definition.id] ?? '#1f7cf2', definition }))
const ours = join(root, 'gallery')
for (const file of existsSync(ours) ? readdirSync(ours).filter(f => f.endsWith('.json')).sort() : []) {
  const { definition, color } = JSON.parse(readFileSync(join(ours, file), 'utf8'))
  const res = validateStrict(definition)
  if (!res.ok) throw new Error(`${file}: ${res.errors.join('; ')}`)
  out.push({ group: 'new', color, definition: res.value })
}
const ids = out.map(x => x.definition.id)
const twice = ids.filter((id, i) => ids.indexOf(id) !== i)
if (twice.length) throw new Error(`duplicate character ids: ${twice.join(', ')}`)
writeFileSync(join(root, 'plugin/src/gallery.json'), `${JSON.stringify(out, null, 1)}\n`)
console.log(`gallery: ${out.filter(x => x.group === 'original').length} original, ${out.filter(x => x.group === 'new').length} new`)
