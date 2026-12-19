// Bundle the runtime plugin: open-bot-avatar (vendored TS) is inlined; the host's SDK and React
// stay external, because the runtime loader rewrites exactly those specifiers to its own shims.
import { build } from 'esbuild'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const result = await build({
  entryPoints: [join(here, 'src/index.js')],
  outfile: join(here, '../desktop/plugin.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  legalComments: 'inline',
  external: ['@hermes/plugin-sdk', 'react', 'react/jsx-runtime'],
  banner: { js: '/* Hermes Avatar Engine, built from plugin/src. Includes open-bot-avatar (MIT, Dominik Scholz): https://github.com/DominikScholz/open-bot-avatar */' },
  metafile: true
})
const out = Object.entries(result.metafile.outputs)[0]
console.log(`built ${out[0]} (${out[1].bytes} bytes)`)
