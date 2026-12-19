// Bundle the runtime plugin: open-bot-avatar (vendored TS) is inlined; the host's SDK and React
// stay external, because the runtime loader rewrites exactly those specifiers to its own shims.
import { build } from 'esbuild'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
/** Full edition, and the one for the Hermes plugin catalog. Not minified, so both can be read. */
for (const [entry, outfile] of [['src/index.js', '../desktop/plugin.js'], ['src/catalog.js', '../catalog/desktop/plugin.js']]) {
  const result = await build({
    entryPoints: [join(here, entry)],
    outfile: join(here, outfile),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    legalComments: 'inline',
    external: ['@hermes/plugin-sdk', 'react', 'react/jsx-runtime'],
    banner: { js: '/* Hermes Avatar Engine, built from plugin/src. Includes open-bot-avatar (MIT, Dominik Scholz): https://github.com/DominikScholz/open-bot-avatar */' },
    metafile: true
  })
  const [file, { bytes }] = Object.entries(result.metafile.outputs)[0]
  console.log(`built ${file} (${bytes} bytes)`)
}
