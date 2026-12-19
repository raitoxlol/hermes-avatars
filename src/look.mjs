// Color, seeded so the same persona+seed always looks the same.

import { galleryColors } from './offline.mjs'
import { pick, seededRandom } from './seed.mjs'

/** Upstream editor swatches minus white/gray (apps/site/src/studio/look.ts BRIGHT). */
export const BRIGHT = ['#a8693f', '#f2384b', '#ff6a1a', '#f8a01c', '#1fbf68', '#14b3a5', '#1f7cf2', '#8b5cf6', '#ec4899']

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

export function chooseColor(persona, seed, definition, explicit) {
  if (explicit) {
    if (!HEX.test(explicit)) throw new Error(`--color must be #rgb or #rrggbb, got ${explicit}`)
    return explicit.toLowerCase()
  }
  const fromGallery = galleryColors()[definition.id]
  const rand = seededRandom(persona, seed, 'color')
  // Gallery objects keep their own color half the time, so two "coffee" bots can still differ.
  return fromGallery && rand() < 0.5 ? fromGallery : pick(rand, BRIGHT)
}

/** Dark ink on light bodies, near-white on dark ones, so the eyes always read at 24px. */
export function eyeColorFor(color) {
  const full = color.length === 4 ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}` : color
  const [r, g, b] = [1, 3, 5].map(i => parseInt(full.slice(i, i + 2), 16) / 255)
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return lum > 0.36 ? '#151515' : '#f7f7f2'
}

function hexRgb(color) {
  const full = color.length === 4 ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}` : color
  return [1, 3, 5].map(i => parseInt(full.slice(i, i + 2), 16))
}

const toHex = rgb => `#${rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/** No backdrop by default: just the character. `--bg #hex` puts a disc with a soft glow behind it. */
export function chooseBackground(explicit) {
  if (!explicit || explicit === 'transparent') return null
  if (!HEX.test(explicit)) throw new Error(`--bg must be #rgb, #rrggbb or transparent, got ${explicit}`)
  const base = hexRgb(explicit.toLowerCase())
  return { base: toHex(base), glow: toHex(base.map(v => v + (255 - v) * 0.12)) }
}
