// Offline engine: no model, no network. A persona that names a known object gets that object's
// silhouette from the vendored starters/gallery; anything else gets a seeded procedural bot. Both
// pass the same strict validation as model output.

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { examples } from '../vendor/open-bot-avatar/src/index.ts'
import { between, hash32, personaKey, pick, round1, seededRandom, slugify } from './seed.mjs'
import { validateStrict } from './validate.mjs'

const GALLERY = join(dirname(fileURLToPath(import.meta.url)), '../vendor/open-bot-avatar/gallery')

/** Keyword → starter/gallery id. Checked as whole words against the persona. */
const OBJECT_WORDS = {
  controller: ['game', 'gamer', 'gaming', 'gamedev', 'controller', 'play'],
  barbell: ['gym', 'fitness', 'workout', 'lift', 'lifting', 'coach', 'trainer', 'barbell'],
  mug: ['coffee', 'tea', 'mug', 'barista', 'morning'],
  lightbulb: ['idea', 'ideas', 'brainstorm', 'invent', 'inventor', 'lightbulb'],
  chat: ['chat', 'support', 'messages', 'messaging', 'social', 'inbox'],
  sprout: ['garden', 'gardening', 'plant', 'plants', 'grow', 'growth', 'sprout'],
  'watering-can': ['watering'],
  book: ['book', 'books', 'study', 'student', 'tutor', 'reading', 'library', 'homework'],
  brain: ['brain', 'think', 'thinker', 'memory', 'research', 'researcher', 'science'],
  bull: ['stocks', 'trading', 'trader', 'market', 'markets', 'bull', 'invest', 'investing'],
  bunny: ['bunny', 'rabbit', 'easter'],
  camera: ['photo', 'photos', 'photography', 'camera', 'video'],
  cat: ['cat', 'kitty', 'kitten', 'purr'],
  cloud: ['cloud', 'devops', 'weather', 'infra', 'infrastructure', 'deploy'],
  egg: ['egg', 'cooking', 'chef', 'kitchen', 'breakfast', 'recipe', 'recipes'],
  ghost: ['ghost', 'spooky', 'halloween', 'night', 'shadow'],
  magnifier: ['search', 'find', 'finder', 'detective', 'investigate', 'audit', 'scout'],
  'paint-brush': ['paint', 'painting', 'painter', 'brush'],
  palette: ['art', 'artist', 'design', 'designer', 'color', 'colors'],
  rocket: ['rocket', 'launch', 'space', 'ship', 'shipping', 'startup'],
  shield: ['security', 'secure', 'guard', 'privacy', 'defense', 'protect'],
  star: ['star', 'favorite', 'celebrity', 'achievement', 'achievements'],
  'witch-hat': ['witch', 'magic', 'wizard', 'spell', 'spells']
}

export function knownDefinitions() {
  const out = new Map(examples.map(def => [def.id, def]))
  for (const file of readdirSync(GALLERY)) {
    if (!file.endsWith('.json') || file === 'colors.json') continue
    const def = JSON.parse(readFileSync(join(GALLERY, file), 'utf8'))
    out.set(def.id, def)
  }
  return out
}

export function galleryColors() {
  return JSON.parse(readFileSync(join(GALLERY, 'colors.json'), 'utf8'))
}

/** The known object a persona names, if any: the earliest keyword in the text wins. */
export function matchObject(persona) {
  const words = String(persona).toLowerCase().match(/[a-z]+/g) ?? []
  for (const word of words) {
    for (const [id, keys] of Object.entries(OBJECT_WORDS)) {
      if (keys.includes(word)) return id
    }
  }
  return null
}

// ---- procedural bots --------------------------------------------------------------------------

const rr = (x0, y0, x1, y1, r) => {
  const c = n => round1(n)
  return (
    `M${c(x0 + r)} ${c(y0)}H${c(x1 - r)}A${c(r)} ${c(r)} 0 0 1 ${c(x1)} ${c(y0 + r)}` +
    `V${c(y1 - r)}A${c(r)} ${c(r)} 0 0 1 ${c(x1 - r)} ${c(y1)}H${c(x0 + r)}` +
    `A${c(r)} ${c(r)} 0 0 1 ${c(x0)} ${c(y1 - r)}V${c(y0 + r)}A${c(r)} ${c(r)} 0 0 1 ${c(x0 + r)} ${c(y0)}Z`
  )
}

const dome = (x0, y0, x1, y1, r) => {
  const c = n => round1(n)
  const rx = (x1 - x0) / 2
  const ry = Math.min(rx * 0.85, (y1 - y0) * 0.55)
  return (
    `M${c(x0)} ${c(y0 + ry)}A${c(rx)} ${c(ry)} 0 0 1 ${c(x1)} ${c(y0 + ry)}` +
    `V${c(y1 - r)}A${c(r)} ${c(r)} 0 0 1 ${c(x1 - r)} ${c(y1)}H${c(x0 + r)}` +
    `A${c(r)} ${c(r)} 0 0 1 ${c(x0)} ${c(y1 - r)}Z`
  )
}

const circle = (cx, cy, r) => {
  const c = n => round1(n)
  return `M${c(cx - r)} ${c(cy)}A${c(r)} ${c(r)} 0 1 1 ${c(cx + r)} ${c(cy)}A${c(r)} ${c(r)} 0 1 1 ${c(cx - r)} ${c(cy)}Z`
}

const tri = (ax, ay, bx, by, cx, cy) => `M${round1(ax)} ${round1(ay)}L${round1(bx)} ${round1(by)}L${round1(cx)} ${round1(cy)}Z`

const BODIES = ['box', 'dome', 'capsule']
const EXTRAS = ['antenna', 'ears', 'feet', 'handles', 'antenna+feet', 'ears+feet', 'none']

function proceduralCandidate(rand, name) {
  const body = pick(rand, BODIES)
  const extra = pick(rand, EXTRAS)
  const hasTop = extra.includes('antenna') || extra.includes('ears')
  const hasFeet = extra.includes('feet')
  const W = between(rand, 58, 74)
  const H = between(rand, 46, 58)
  const top = hasTop ? 24 : 16
  const bottom = hasFeet ? 82 : 86
  const y0 = Math.max(top, Math.min((top + bottom - H) / 2, bottom - H))
  const y1 = y0 + H
  const x0 = 50 - W / 2
  const x1 = 50 + W / 2
  const r = body === 'capsule' ? Math.min(H / 2, W / 2) - 0.5 : between(rand, 9, 16)
  const parts = [body === 'dome' ? dome(x0, y0, x1, y1, r) : rr(x0, y0, x1, y1, r)]

  if (extra.includes('antenna')) {
    const ball = between(rand, 4.2, 5.5)
    const tipY = Math.max(9 + ball, y0 - between(rand, 9, 13))
    parts.push(rr(48, tipY, 52, y0 + 6, 2))
    parts.push(circle(50, tipY, ball))
  }
  if (extra.includes('ears')) {
    const inset = between(rand, 5, 9)
    const span = between(rand, 13, 17)
    const lift = Math.min(between(rand, 11, 15), y0 - 9)
    parts.push(tri(x0 + inset, y0 + 7, x0 + inset + 3, y0 - lift, x0 + inset + span, y0 + 5))
    parts.push(tri(x1 - inset - span, y0 + 5, x1 - inset - 3, y0 - lift, x1 - inset, y0 + 7))
  }
  if (hasFeet) {
    const fw = between(rand, 11, 15)
    const gap = between(rand, 7, 13)
    const fy1 = Math.min(91, y1 + between(rand, 5, 8))
    parts.push(rr(50 - gap - fw, y1 - 6, 50 - gap, fy1, 3.5))
    parts.push(rr(50 + gap, y1 - 6, 50 + gap + fw, fy1, 3.5))
  }
  if (extra === 'handles') {
    const hh = between(rand, 14, 20)
    const cy = (y0 + y1) / 2 + between(rand, -3, 3)
    parts.push(rr(Math.max(9, x0 - 7), cy - hh / 2, x0 + 5, cy + hh / 2, 4))
    parts.push(rr(x1 - 5, cy - hh / 2, Math.min(91, x1 + 7), cy + hh / 2, 4))
  }

  const scale = round1(between(rand, 1, 1.15))
  const spacing = round1(between(rand, 15, 18) * scale)
  const eyeY = body === 'dome' ? y0 + H * 0.52 : y0 + H * 0.46
  return {
    version: 1,
    id: slugify(name),
    name: name.slice(0, 40),
    body: { path: parts.join('') },
    eyes: { x: 50, y: round1(eyeY), spacing, scale }
  }
}

function botName(persona) {
  const named = /\b(?:named|called)\s+([A-Za-z][A-Za-z0-9 -]{0,30})/i.exec(persona)
  if (named) return named[1].trim().replace(/\s+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
  return 'Bot'
}

/**
 * @returns {{definition: object, source: string, report: string, attempts: number}}
 */
export function generateOffline(persona, seed) {
  const objectId = matchObject(persona)
  if (objectId) {
    const def = knownDefinitions().get(objectId)
    const res = validateStrict(def)
    if (res.ok) return { definition: res.value, source: `offline:object:${objectId}`, report: res.report, attempts: 1 }
  }
  const name = botName(persona)
  const rand = seededRandom(persona, seed, 'shape')
  let last
  for (let attempt = 1; attempt <= 64; attempt += 1) {
    const candidate = proceduralCandidate(rand, name)
    candidate.id = slugify(`${name}-${(hash32(personaKey(persona, seed)) % 46656).toString(36)}`)
    const res = validateStrict(candidate)
    if (res.ok) return { definition: res.value, source: 'offline:procedural', report: res.report, attempts: attempt }
    last = res.errors
  }
  throw new Error(`offline engine found no valid shape in 64 tries:\n${(last ?? []).join('\n')}`)
}
