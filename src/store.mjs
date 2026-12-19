// Where things live. All local files; nothing is uploaded anywhere.
//
//   $HERMES_HOME/avatar-engine/cache/<key>.json       generated definitions by (persona, seed, engine)
//   $HERMES_HOME/avatar-engine/agents/<id>/…          avatar.webp, definition.json, preview.svg
//   $HERMES_HOME/avatar-engine/backups/…              any avatar.* a profile had before --set-agent
//   <profile>/assets/avatar.webp                      the profile's own avatar asset (profiles.get_asset)

import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const HERMES_HOME = process.env.HERMES_AVATAR_HERMES_HOME || join(homedir(), '.hermes')
export const ENGINE_HOME = process.env.HERMES_AVATAR_HOME || join(HERMES_HOME, 'avatar-engine')
const PROFILE_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/

export function writeAtomic(file, data) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, data)
  renameSync(tmp, file)
}

export function cacheKey(persona, seed, engine) {
  return createHash('sha256').update(JSON.stringify([String(persona).trim().replace(/\s+/g, ' ').toLowerCase(), String(seed), engine])).digest('hex').slice(0, 20)
}

export function readCache(key) {
  const file = join(ENGINE_HOME, 'cache', `${key}.json`)
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
}

export function writeCache(key, entry) {
  writeAtomic(join(ENGINE_HOME, 'cache', `${key}.json`), `${JSON.stringify(entry, null, 2)}\n`)
}

/** Profile directory for an agent id, as Hermes lays them out ('default' is the root home). */
export function profileDir(agentId) {
  if (!PROFILE_ID.test(agentId)) throw new Error(`agent id must match ${PROFILE_ID} (got ${agentId})`)
  return agentId === 'default' ? HERMES_HOME : join(HERMES_HOME, 'profiles', agentId)
}

/**
 * Install the poster as the profile's avatar asset, the way profiles.set_asset does: one canonical
 * avatar.<ext> per profile. A previous avatar of another kind is moved to backups first.
 */
export function installProfileAsset(agentId, posterFile) {
  const dir = profileDir(agentId)
  if (!existsSync(dir)) throw new Error(`no Hermes profile '${agentId}' at ${dir} (use --create-agent to make one)`)
  const assets = join(dir, 'assets')
  mkdirSync(assets, { recursive: true })
  const backups = []
  for (const name of readdirSync(assets)) {
    if (!/^avatar\.(png|jpg|webp)$/.test(name)) continue
    const target = join(assets, name)
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const backup = join(ENGINE_HOME, 'backups', agentId, `${stamp}-${name}`)
    mkdirSync(dirname(backup), { recursive: true })
    copyFileSync(target, backup)
    if (name !== 'avatar.webp') unlinkSync(target)
    backups.push(backup)
  }
  const dest = join(assets, 'avatar.webp')
  const tmp = join(assets, 'avatar.webp.tmp')
  copyFileSync(posterFile, tmp)
  renameSync(tmp, dest)
  return { asset: dest, bytes: statSync(dest).size, backups }
}
