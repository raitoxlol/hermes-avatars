// The fallback/anchor raster: a short idle loop as an animated WebP, rendered from the definition
// with the upstream pure SVG renderer (no DOM), rasterized by rsvg-convert, encoded by ffmpeg.
// Every surface that cannot run the plugin still shows a moving avatar; the plugin recognizes this
// exact image in the orb slot and swaps in the live canvas renderer.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { renderAvatarSvg } from '../vendor/open-bot-avatar/src/index.ts'

const NUMBERS = /-?\d+(?:\.\d+)?/g

function numbers(svg) {
  return (svg.match(NUMBERS) ?? []).map(Number)
}

function poseDistance(a, b) {
  if (a.length !== b.length) return Infinity
  let d = 0
  for (let i = 0; i < a.length; i += 1) d += Math.abs(a[i] - b[i])
  return d / a.length
}

/**
 * Pick the loop length in [minS, maxS] whose last pose is closest to the first, so the wrap is
 * not a visible jump. Idle motion is a sum of slow waves plus blinks; this just searches it.
 */
/** Put an opaque disc backdrop under the avatar: a flat tint plus a soft glow behind the face. */
export function withBackground(svg, bg) {
  if (!bg) return svg
  const defs =
    `<defs><radialGradient id="hab-glow" cx="50%" cy="42%" r="62%">` +
    `<stop offset="0" stop-color="${bg.glow}"/><stop offset="1" stop-color="${bg.base}"/></radialGradient></defs>` +
    `<rect x="-50%" y="-50%" width="200%" height="200%" fill="url(#hab-glow)"/>`
  return svg.replace(/(<svg\b[^>]*>)/, `$1${defs}`)
}

export function bestLoop(definition, opts, minS = 3, maxS = 6, step = 0.05) {
  const first = numbers(renderAvatarSvg(definition, { ...opts, time: 0 }))
  let best = { seconds: minS, distance: Infinity }
  for (let t = minS; t <= maxS + 1e-9; t += step) {
    const d = poseDistance(first, numbers(renderAvatarSvg(definition, { ...opts, time: t })))
    if (d < best.distance) best = { seconds: Math.round(t * 100) / 100, distance: d }
  }
  return best
}

/**
 * @param {object} definition validated avatar definition
 * @param {{color: string, eyeColor: string, background?: {base: string, glow: string} | null, out: string, size?: number, fps?: number, quality?: number, workdir?: string}} o
 */
export function renderPoster(definition, o) {
  const size = o.size ?? 128
  const fps = o.fps ?? 10
  const quality = o.quality ?? 60
  const look = { color: o.color, eyeColor: o.eyeColor, state: 'idle', mood: 'neutral' }
  const loop = bestLoop(definition, look)
  const frames = Math.max(2, Math.round(loop.seconds * fps))
  // tmpdir() may be a small tmpfs with a quota; callers can pass a roomier workdir.
  const dir = mkdtempSync(join(o.workdir ?? tmpdir(), 'hermes-avatar-'))
  try {
    for (let i = 0; i < frames; i += 1) {
      const svg = withBackground(renderAvatarSvg(definition, { ...look, time: (i / frames) * loop.seconds, size }), o.background)
      const base = join(dir, `f${String(i).padStart(4, '0')}`)
      writeFileSync(`${base}.svg`, svg)
      execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), '-o', `${base}.png`, `${base}.svg`])
    }
    execFileSync(
      'ffmpeg',
      [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-framerate', String(fps),
        '-i', join(dir, 'f%04d.png'),
        '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', String(quality),
        '-compression_level', '6', '-loop', '0', '-pix_fmt', 'yuva420p',
        o.out
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    )
    const pngs = readdirSync(dir).filter(f => f.endsWith('.png')).length
    return { out: o.out, bytes: statSync(o.out).size, frames: pngs, fps, seconds: frames / fps, size, loopError: Number.isFinite(loop.distance) ? loop.distance : null }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Static SVG preview (README, terminal users, quick look). */
export function renderPreviewSvg(definition, { color, eyeColor, background = null, size = 256 }) {
  return withBackground(renderAvatarSvg(definition, { color, eyeColor, size, state: 'idle', mood: 'neutral' }), background)
}

export function dataUrl(file, mime = 'image/webp') {
  return `data:${mime};base64,${readFileSync(file).toString('base64')}`
}
