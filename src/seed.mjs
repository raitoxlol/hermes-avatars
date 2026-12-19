// Deterministic randomness: every output of the engine is a pure function of (persona, seed).

/** 32-bit FNV-1a over a string. */
export function hash32(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** mulberry32: small, fast, good enough for shape and color choices. */
export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Canonical key for a (persona, seed) pair: whitespace and case do not change the avatar. */
export function personaKey(persona, seed) {
  return `${String(persona).trim().replace(/\s+/g, ' ').toLowerCase()}\u0000${String(seed ?? 0)}`
}

export function seededRandom(persona, seed, salt = '') {
  return rng(hash32(personaKey(persona, seed) + salt))
}

export const pick = (rand, list) => list[Math.floor(rand() * list.length) % list.length]

export const between = (rand, lo, hi) => lo + (hi - lo) * rand()

export const round1 = n => Math.round(n * 10) / 10

/** Lowercase slug of 1-40 chars, as the avatar contract requires. */
export function slugify(text, fallback = 'bot') {
  const slug = String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
  return slug || fallback
}
