#!/usr/bin/env -S node --disable-warning=ExperimentalWarning
// hermes-avatar: one command from a persona to a live, animated agent avatar in Hermes.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { writeLook } from '../plugin/src/look.js'
import { chooseBackground, chooseColor, eyeColorFor } from '../src/look.mjs'
import { generateWithModel } from '../src/model.mjs'
import { generateOffline } from '../src/offline.mjs'
import { dataUrl, renderPoster, renderPreviewSvg } from '../src/poster.mjs'
import {
  ENGINE_HOME, cacheKey, installProfileAsset, profileDir, readCache, writeCache
} from '../src/store.mjs'
import { validateStrict } from '../src/validate.mjs'

const USAGE = `hermes-avatar — animated per-agent avatars for Hermes (open-bot-avatar engine)

  hermes-avatar generate --persona "<text>" [--seed N] [--engine auto|claude|hermes|offline]
                         [--model M] [--provider P] [--color #hex] [--bg #hex|transparent]
                         [--out <file.json|file.webp|file.svg|dir>]
                         [--set-agent <agent-id> [--create-agent]] [--fresh] [--json]
  hermes-avatar validate <definition.json>

Engines: claude = local \`claude -p\`, hermes = Hermes' configured model (or --model/--provider),
offline = seeded, no model. auto tries hermes, then claude, then offline, and says which one ran.
The same --persona and --seed with the same engine always give the same avatar (cached).`

function fail(msg, code = 1) {
  console.error(`hermes-avatar: ${msg}`)
  process.exit(code)
}

function generateDefinition({ persona, seed, engine, model, provider, fresh }, say) {
  const order = engine === 'auto' ? ['hermes', 'claude', 'offline'] : [engine]
  const errors = []
  for (const eng of order) {
    const key = cacheKey(persona, seed, eng === 'offline' ? 'offline' : `${eng}:${model ?? ''}:${provider ?? ''}`)
    const cached = !fresh && readCache(key)
    if (cached) {
      const res = validateStrict(cached.definition)
      if (res.ok) {
        say(`cache hit (${cached.source}, ${key})`)
        return { ...cached, cacheKey: key, cached: true }
      }
    }
    try {
      say(`generating with ${eng}…`)
      const out = eng === 'offline' ? generateOffline(persona, seed) : generateWithModel(persona, { engine: eng, model, provider })
      const entry = { persona, seed, source: out.source, definition: out.definition, report: out.report, attempts: out.attempts, createdAt: new Date().toISOString() }
      writeCache(key, entry)
      return { ...entry, cacheKey: key, cached: false }
    } catch (err) {
      errors.push(`${eng}: ${err.message.split('\n').slice(0, 3).join(' / ')}`)
      say(`  ${eng} failed: ${err.message.split('\n')[0]}`)
    }
  }
  throw new Error(`no engine produced a valid avatar:\n  ${errors.join('\n  ')}`)
}

function createAgent(agentId, say) {
  const dir = profileDir(agentId)
  if (existsSync(dir)) return false
  say(`creating Hermes profile ${agentId}…`)
  const res = spawnSync('hermes', ['profile', 'create', agentId, '--no-alias', '--no-credentials'], { encoding: 'utf8' })
  if (res.status !== 0 || !existsSync(dir)) {
    throw new Error(`hermes profile create ${agentId} failed: ${(res.stderr || res.stdout || '').trim().split('\n').slice(-3).join(' / ')}`)
  }
  return true
}

/** #abc to #aabbcc: a stored look only takes the long form. */
const longHex = c => (c.length === 4 ? `#${[...c.slice(1)].map(x => x + x).join('')}` : c)

function cmdGenerate(args) {
  const { values } = parseArgs({
    args,
    options: {
      persona: { type: 'string' },
      seed: { type: 'string', default: '0' },
      engine: { type: 'string', default: 'auto' },
      model: { type: 'string' },
      provider: { type: 'string' },
      color: { type: 'string' },
      bg: { type: 'string' },
      out: { type: 'string' },
      'set-agent': { type: 'string' },
      'create-agent': { type: 'boolean', default: false },
      fresh: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false }
    }
  })
  if (!values.persona?.trim()) fail('--persona is required')
  if (!['auto', 'claude', 'hermes', 'offline'].includes(values.engine)) fail(`unknown --engine ${values.engine}`)
  if (!values.out && !values['set-agent']) fail('give --out and/or --set-agent')
  const say = values.json ? () => {} : msg => console.error(msg)
  const persona = values.persona.trim()
  const seed = values.seed
  const agentId = values['set-agent']?.trim().toLowerCase()
  if (agentId) {
    profileDir(agentId) // validates the id before any model call
    if (values['create-agent']) createAgent(agentId, say)
    else if (!existsSync(profileDir(agentId))) fail(`no Hermes profile '${agentId}'; add --create-agent to make one`)
  }

  const gen = generateDefinition({ persona, seed, engine: values.engine, model: values.model, provider: values.provider, fresh: values.fresh }, say)
  const definition = gen.definition
  const color = chooseColor(persona, seed, definition, values.color)
  const eyeColor = eyeColorFor(color)
  const background = chooseBackground(values.bg)
  say(`definition ${definition.id} (${gen.source}): ${gen.report}`)

  // Render into the engine's own folder, then copy to wherever --out asks.
  const workId = agentId ?? `preview-${gen.cacheKey}`
  const workDir = join(ENGINE_HOME, 'agents', workId)
  mkdirSync(workDir, { recursive: true })
  const posterFile = join(workDir, 'avatar.webp')
  say('rendering idle loop…')
  const poster = renderPoster(definition, { color, eyeColor, background, out: posterFile, workdir: workDir })
  writeFileSync(join(workDir, 'definition.json'), `${JSON.stringify(definition, null, 2)}\n`)
  writeFileSync(join(workDir, 'preview.svg'), renderPreviewSvg(definition, { color, eyeColor, background }))
  say(`poster ${poster.bytes} bytes, ${poster.frames} frames @ ${poster.fps} fps, ${poster.seconds.toFixed(2)} s loop`)
  if (poster.bytes > 300 * 1024) fail(`poster is ${poster.bytes} bytes, over the 300 KB budget`)

  const bundle = { persona, seed, source: gen.source, definition, color, eyeColor, background }
  const written = []
  if (values.out) {
    const out = resolve(values.out)
    const ext = extname(out).toLowerCase()
    const put = (file, data) => {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, data)
      written.push(file)
    }
    if (ext === '.json') put(out, `${JSON.stringify(bundle, null, 2)}\n`)
    else if (ext === '.webp') put(out, readFileSync(posterFile))
    else if (ext === '.svg') put(out, renderPreviewSvg(definition, { color, eyeColor, background }))
    else {
      put(join(out, 'avatar.json'), `${JSON.stringify(bundle, null, 2)}\n`)
      put(join(out, 'definition.json'), `${JSON.stringify(definition)}\n`)
      put(join(out, 'avatar.webp'), readFileSync(posterFile))
      put(join(out, 'preview.svg'), renderPreviewSvg(definition, { color, eyeColor, background }))
    }
  }

  let agent = null
  if (agentId) {
    // The look rides inside the picture, so the plugin can draw it live wherever Hermes shows it.
    const look = { agent: agentId, definition, color: longHex(color), eyeColor, material: 'flat', background }
    const picture = writeLook(dataUrl(posterFile), look)
    writeFileSync(posterFile, Buffer.from(picture.slice(picture.indexOf(',') + 1), 'base64'))
    const asset = installProfileAsset(agentId, posterFile)
    agent = { id: agentId, asset: asset.asset, backups: asset.backups }
    say(`agent ${agentId}: ${asset.asset}${asset.backups.length ? ` (previous avatar backed up: ${asset.backups.map(b => basename(b)).join(', ')})` : ''}`)
  }

  const result = { ...bundle, report: gen.report, cached: gen.cached, poster, written, agent }
  if (values.json) console.log(JSON.stringify(result, null, 2))
  else {
    for (const f of written) console.log(f)
    if (agent) console.log(`set ${agentId}: reload Hermes (web or desktop) to see it`)
  }
}

function cmdValidate([file]) {
  if (!file) fail('validate <definition.json>')
  let input = JSON.parse(readFileSync(file, 'utf8'))
  if (input && input.definition) input = input.definition // accept our avatar.json bundle too
  const res = validateStrict(input)
  if (!res.ok) {
    for (const e of res.errors) console.error(`error: ${e}`)
    process.exit(1)
  }
  console.error(`ok: ${res.report}`)
  console.log(JSON.stringify(res.value))
}

const [cmd, ...rest] = process.argv.slice(2)
try {
  if (cmd === 'generate') cmdGenerate(rest)
  else if (cmd === 'validate') cmdValidate(rest)
  else {
    console.log(USAGE)
    process.exit(cmd && cmd !== 'help' && cmd !== '--help' && cmd !== '-h' ? 2 : 0)
  }
} catch (err) {
  fail(err.message)
}
