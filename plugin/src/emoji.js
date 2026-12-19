/**
 * Any emoji as an avatar. traceEmoji() turns the glyph into an open-bot-avatar body (outline, eyes, colour), so every
 * finish works on it, and emojiMaterial() is a finish that draws the emoji itself, in full colour, as a thick
 * cut-out that turns with the body. The glyph always comes from the device's own emoji font; a look only stores the
 * characters and where they sit.
 */
import { mountCanvas, paintCanvas, releaseCanvas } from '../../vendor/open-bot-avatar/src/dom/paint.ts'
import { paintEye } from '../../vendor/open-bot-avatar/src/dom/eye.ts'
import { liveFrame, projectPoint } from '../../vendor/open-bot-avatar/src/render.ts'
import { validateAvatar } from '../../vendor/open-bot-avatar/src/validate.ts'
import { FACE_ROOM_TARGET, faceRoom } from '../../vendor/open-bot-avatar/src/volume.ts'
import { isEmoji } from './look.js'

const FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",emoji,sans-serif'
/** The last emoji in what someone typed or pasted, or null. */
export function emojiIn(text) {
  const parts = Intl.Segmenter ? Array.from(new Intl.Segmenter().segment(text), s => s.segment) : Array.from(text)
  const found = parts.filter(isEmoji).pop()
  if (!found) return null
  return /^\p{Emoji_Presentation}|\u200D|\uFE0F|\p{Emoji_Modifier}|\p{RI}/u.test(found) ? found : `${found}\uFE0F` // the colour form, not the text one
}

// ---- emoji that already have a face ----------------------------------------------------------

const FACE_RANGES = [
  [0x1f600, 0x1f644], [0x1f910, 0x1f917], [0x1f920, 0x1f92f], [0x1f970, 0x1f97a], [0x1fae0, 0x1fae9], [0x2639, 0x263a], // faces
  [0x1f646, 0x1f64e], [0x1f466, 0x1f478], [0x1f47b, 0x1f47e], [0x1f47f, 0x1f480], [0x1f479, 0x1f47a], [0x1f481, 0x1f483], [0x1f486, 0x1f487], [0x1f9d0, 0x1f9df], [0x1f9b8, 0x1f9b9], [0x1f574, 0x1f575], // people and creatures
  [0x1f400, 0x1f43d], [0x1f43f, 0x1f43f], [0x1f980, 0x1f9ae], [0x1f577, 0x1f577], [0x1f54a, 0x1f54a], [0x1fab0, 0x1fab3], [0x1fabc, 0x1fabf], [0x1face, 0x1facf], // animals
  [0x1f31a, 0x1f31e], [0x1f383, 0x1f383], [0x1f385, 0x1f385], [0x1f47c, 0x1f47c], [0x1f4a9, 0x1f4a9], [0x1f5ff, 0x1f5ff], [0x1f9f8, 0x1f9f8], [0x1fa86, 0x1fa86], [0x2603, 0x2603], [0x26c4, 0x26c4], [0x2620, 0x2620], [0x1f440, 0x1f441]
]
export const hasFace = emoji => {
  const c = emoji.codePointAt(0)
  return FACE_RANGES.some(([a, b]) => c >= a && c <= b)
}

const YELLOW = c => (c >= 0x1f600 && c <= 0x1f637) || (c >= 0x1f641 && c <= 0x1f644) || (c >= 0x1f910 && c <= 0x1f917) || (c >= 0x1f920 && c <= 0x1f92f) || (c >= 0x1f970 && c <= 0x1f97a) || (c >= 0x1fae0 && c <= 0x1fae9) || c === 0x1f9d0 || c === 0x263a || c === 0x2639
const CAT = c => c >= 0x1f638 && c <= 0x1f640

/** Faces change expression with the agent: the same head, so the swap reads as a reaction. */
function expression(emoji, state) {
  const c = emoji.codePointAt(0)
  if (YELLOW(c)) return { done: '🥳', working: '🤓', waiting: '🥺' }[state] ?? emoji
  if (CAT(c)) return { done: '😸', working: '😼', waiting: '😿' }[state] ?? emoji
  return emoji
}

// ---- the glyph -------------------------------------------------------------------------------

const PROBE = 200 // font size the glyph is drawn at, once; everything else scales that picture
const glyphs = new Map()
const masters = new Map()

function pen(w, h, read = false) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d', { willReadFrequently: read })
}

/** The glyph in the middle of a square of 2 × PROBE. Measured and scaled from here. */
function master(emoji) {
  let ctx = masters.get(emoji)
  if (ctx) return ctx
  ctx = pen(2 * PROBE, 2 * PROBE, true)
  ctx.font = `${PROBE}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ff00ff' // a colour glyph ignores this; a missing or plain one shows it
  ctx.fillText(emoji, PROBE, PROBE)
  if (masters.size > 24) masters.clear()
  masters.set(emoji, ctx)
  return ctx
}

/** Where the glyph's ink sits, in units of PROBE from the square's middle; null if this device has no colour glyph. */
function measure(emoji) {
  if (glyphs.has(emoji)) return glyphs.get(emoji)
  const N = PROBE * 2
  const { data } = master(emoji).getImageData(0, 0, N, N)
  let x0 = N, y0 = N, x1 = 0, y1 = 0, ink = 0, plain = 0
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = 4 * (y * N + x)
    if (data[i + 3] < 40) continue
    ink++
    if (data[i] > 240 && data[i + 1] < 15 && data[i + 2] > 240) plain++
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  const wide = (x1 - x0) / (y1 - y0 || 1) > 1.45 // a joined emoji this font draws as several
  const found = ink < 400 || plain > ink * 0.5 || (wide && emoji.includes('\u200D')) ? null : { x: (x0 - N / 2) / PROBE, y: (y0 - N / 2) / PROBE, w: (x1 - x0 + 1) / PROBE, h: (y1 - y0 + 1) / PROBE }
  if (glyphs.size > 400) glyphs.clear()
  glyphs.set(emoji, found)
  return found
}

/** Draw `emoji` at the size and place at which `base`'s ink fills `box`, so expressions keep one head size. */
function drawGlyph(ctx, emoji, base, box) {
  const g = measure(base)
  if (!g) return false
  const size = Math.min(box.w / g.w, box.h / g.h)
  const x = box.x + box.w / 2 - (g.x + g.w / 2) * size
  const y = box.y + box.h / 2 - (g.y + g.h / 2) * size
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(master(emoji).canvas, x - size, y - size, 2 * size, 2 * size)
  return true
}

// ---- glyph to body ---------------------------------------------------------------------------

const PX = 2 // grid cells per viewBox unit
const G = 100 * PX
const SPAN = 80 // the art's longer side, viewBox units

/** Distance in cells from each cell to the nearest one where `on` is false. */
function distanceTo(on) {
  const d = new Float32Array(G * G)
  for (let i = 0; i < d.length; i++) d[i] = on[i] ? 1e6 : 0
  const at = (x, y) => (x < 0 || y < 0 || x >= G || y >= G ? 0 : d[y * G + x])
  const SQ = Math.SQRT2
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const i = y * G + x
    if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + SQ, at(x + 1, y - 1) + SQ)
  }
  for (let y = G - 1; y >= 0; y--) for (let x = G - 1; x >= 0; x--) {
    const i = y * G + x
    if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + SQ, at(x - 1, y + 1) + SQ)
  }
  return d
}

const not = a => a.map(v => (v ? 0 : 1))
const grow = (a, units) => (units ? distanceTo(not(a)).map(v => (v <= units * PX ? 1 : 0)) : a)
const shrink = (a, units) => (units ? distanceTo(a).map(v => (v > units * PX ? 1 : 0)) : a)
const count = a => a.reduce((n, v) => n + (v ? 1 : 0), 0)

/** The cells joined to `seed` through cells equal to it. */
function flood(a, seed, seen) {
  const want = a[seed]
  const stack = [seed]
  const out = []
  seen[seed] = 1
  while (stack.length) {
    const i = stack.pop()
    out.push(i)
    const x = i % G
    for (const j of [x > 0 ? i - 1 : -1, x < G - 1 ? i + 1 : -1, i - G, i + G]) {
      if (j < 0 || j >= a.length || seen[j] || a[j] !== want) continue
      seen[j] = 1
      stack.push(j)
    }
  }
  return out
}

/** The largest piece of `a`, with its holes filled. */
function solid(a) {
  const seen = new Uint8Array(G * G)
  let best = []
  for (let i = 0; i < a.length; i++) if (a[i] && !seen[i]) {
    const piece = flood(a, i, seen)
    if (piece.length > best.length) best = piece
  }
  const one = new Uint8Array(G * G)
  for (const i of best) one[i] = 1
  const outside = new Uint8Array(G * G)
  flood(one, 0, outside)
  return outside.map(v => (v ? 0 : 1))
}

/** The outline of `a` as one smooth closed path. */
function outline(a) {
  // Blur, then follow the half-way line: round, with no staircase.
  let f = Float32Array.from(a)
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float32Array(G * G)
    for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) {
      let s = 0
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += f[(y + j) * G + x + i]
      next[y * G + x] = s / 9
    }
    f = next
  }
  const links = new Map()
  const v = (x, y) => f[y * G + x]
  for (let y = 0; y < G - 1; y++) for (let x = 0; x < G - 1; x++) {
    const [p, q, r, s] = [v(x, y), v(x + 1, y), v(x + 1, y + 1), v(x, y + 1)]
    const code = (p > 0.5) | ((q > 0.5) << 1) | ((r > 0.5) << 2) | ((s > 0.5) << 3)
    if (!code || code === 15) continue
    const t = { key: `h${x},${y}`, at: () => [x + (0.5 - p) / (q - p), y] }
    const b = { key: `h${x},${y + 1}`, at: () => [x + (0.5 - s) / (r - s), y + 1] }
    const l = { key: `v${x},${y}`, at: () => [x, y + (0.5 - p) / (s - p)] }
    const e = { key: `v${x + 1},${y}`, at: () => [x + 1, y + (0.5 - q) / (r - q)] }
    const lines = { 1: [[l, t]], 2: [[t, e]], 3: [[l, e]], 4: [[e, b]], 5: [[l, t], [e, b]], 6: [[t, b]], 7: [[l, b]], 8: [[b, l]], 9: [[b, t]], 10: [[t, e], [b, l]], 11: [[b, e]], 12: [[e, l]], 13: [[e, t]], 14: [[t, l]] }[code]
    for (const [from, to] of lines) links.set(from.key, { to: to.key, p: from.at() })
  }
  let ring = []
  while (links.size) {
    const loop = []
    let key = links.keys().next().value
    while (links.has(key)) {
      const { to, p } = links.get(key)
      links.delete(key)
      loop.push(p)
      key = to
    }
    if (loop.length > ring.length) ring = loop
  }
  // Even steps along the line, as curves through their midpoints.
  const at = ring.map(([x, y]) => [(x + 0.5) / PX, (y + 0.5) / PX])
  const steps = at.map((p, i) => Math.hypot(p[0] - at[(i + 1) % at.length][0], p[1] - at[(i + 1) % at.length][1]))
  const length = steps.reduce((x, y) => x + y, 0)
  const n = Math.max(24, Math.min(150, Math.round(length / 2.2)))
  const pts = []
  let i = 0, done = 0
  for (let k = 0; k < n; k++) {
    const want = (k / n) * length
    while (i < steps.length - 1 && done + steps[i] < want) done += steps[i++]
    const t = steps[i] ? Math.min(1, (want - done) / steps[i]) : 0
    const [p, q] = [at[i], at[(i + 1) % at.length]]
    pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
  }
  const r = x => Math.round(x * 10) / 10
  const mid = (p, q) => `${r((p[0] + q[0]) / 2)} ${r((p[1] + q[1]) / 2)}`
  return `M${mid(pts[n - 1], pts[0])}${pts.map((p, k) => `Q${r(p[0])} ${r(p[1])} ${mid(p, pts[(k + 1) % n])}`).join('')}Z`
}

/** The best spot for a pair of eyes on `a`: as large as fits, then near the middle and a little high. */
function placeEyes(a) {
  const room = distanceTo(a)
  let x0 = G, x1 = 0, y0 = G, y1 = 0
  for (let i = 0; i < a.length; i++) if (a[i]) {
    const x = i % G, y = (i / G) | 0
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  const [cx, cy] = [(x0 + x1) / 2 / PX, (y0 + (y1 - y0) * 0.45) / PX]
  const get = (x, y) => (room[Math.round(y * PX) * G + Math.round(x * PX)] ?? 0) / PX
  for (const scale of [1.2, 1.05, 0.9, 0.75, 0.62]) {
    const spacing = 14.5 * scale
    const reach = 3.6 * scale // the straight part of the pill, half
    let best = null
    for (let y = 12; y <= 88; y += 1) for (let x = 12; x <= 88; x += 1) {
      const free = Math.min(...[-1, 1].flatMap(s => [-1, 0, 1].map(t => get(x + (s * spacing) / 2, y + t * reach * 1.45)))) - 2.9 * scale
      if (free < FACE_ROOM_TARGET) continue
      const score = Math.min(free, 9) * 0.8 - Math.hypot(x - cx, (y - cy) * 1.2)
      if (!best || score > best.score) best = { score, eyes: { x, y, spacing: Math.round(spacing * 10) / 10, scale } }
    }
    if (best) return best.eyes
  }
  return null
}

const hex = rgb => `#${rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/** The emoji's own main colour: the biggest family, preferring vivid ones over greys. */
function mainColor(data) {
  const bins = new Map()
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b)
    const weight = (0.25 + (hi - lo) / 255) * (hi < 60 ? 0.3 : 1)
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5)
    const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
    bin.n += weight; bin.r += r * weight; bin.g += g * weight; bin.b += b * weight
    bins.set(key, bin)
  }
  const best = [...bins.values()].sort((a, b) => b.n - a.n)[0]
  return best ? hex([best.r / best.n, best.g / best.n, best.b / best.n]) : '#f8a01c'
}

const traced = new Map()

/**
 * @returns {{ definition: object, color: string, emoji: { char: string, box: {x: number, y: number, w: number, h: number}, eyes: boolean } } | null}
 *   null when this device has no such emoji
 */
export function traceEmoji(char) {
  if (traced.has(char)) return traced.get(char)
  const g = measure(char)
  const result = g && trace(char, g)
  traced.set(char, result)
  return result
}

function trace(char, g) {
  // A thin emoji gets a plumper body until eyes fit on it.
  for (const plump of [0, 3, 6, 10, 15]) {
    const span = SPAN - 2 * plump
    const k = span / Math.max(g.w, g.h)
    const box = { x: 50 - (g.w * k) / 2, y: 50 - (g.h * k) / 2, w: g.w * k, h: g.h * k }
    const ctx = pen(G, G, true)
    ctx.scale(PX, PX)
    drawGlyph(ctx, char, char, box)
    const { data } = ctx.getImageData(0, 0, G, G)
    const ink = new Uint8Array(G * G)
    for (let i = 0; i < ink.length; i++) ink[i] = data[4 * i + 3] > 110 ? 1 : 0
    // Bridge loose bits (sparkles, a pair of eyes) until it is one piece.
    const all = count(ink)
    let body = null
    for (const gap of [1, 3, 6, 10]) {
      body = solid(shrink(grow(ink, gap + plump), gap))
      let kept = 0
      for (let i = 0; i < ink.length; i++) if (ink[i] && body[i]) kept++
      if (kept >= all * 0.95) break
    }
    const own = placeEyes(ink) // on the picture itself
    const eyes = own ?? placeEyes(body)
    if (!eyes) continue
    const code = [...char].map(c => c.codePointAt(0).toString(16)).join('-').slice(0, 34)
    const checked = validateAvatar({ version: 1, id: `emoji-${code}`.replace(/-+$/, ''), name: char, body: { path: outline(body) }, eyes })
    if (!checked.ok || faceRoom(checked.value).clearance < 2) continue
    const r = n => Math.round(n * 100) / 100
    return { definition: checked.value, color: mainColor(data), emoji: { char, box: { x: r(box.x), y: r(box.y), w: r(box.w), h: r(box.h) }, eyes: !!own && !hasFace(char) } }
  }
  return null
}

// ---- the finish ------------------------------------------------------------------------------

const HALF = 4.5 // half the cut-out's thickness, viewBox units
const REACH = 72 // half the width of a sprite, viewBox units: room for a party hat or a halo
const sprites = new Map()

/** The emoji once as it is and once darkened for the edge, at `scale` pixels per unit. */
function spritesOf(char, base, box, scale) {
  const px = Math.min(1024, 64 * Math.ceil((2 * REACH * scale) / 64))
  const key = `${char}|${base}|${box.x},${box.y},${box.w},${box.h}|${px}`
  let pair = sprites.get(key)
  if (pair) return pair
  const draw = () => {
    const ctx = pen(px, px)
    const k = px / (2 * REACH)
    ctx.setTransform(k, 0, 0, k, (REACH - 50) * k, (REACH - 50) * k)
    return drawGlyph(ctx, char, base, box) ? ctx : null
  }
  const face = draw()
  const edge = face && draw()
  if (edge) {
    edge.setTransform(1, 0, 0, 1, 0, 0)
    edge.globalCompositeOperation = 'source-atop'
    edge.fillStyle = 'rgba(0,0,0,.34)'
    edge.fillRect(0, 0, px, px)
  }
  pair = edge ? { face: face.canvas, edge: edge.canvas } : null
  if (sprites.size > 60) sprites.clear()
  sprites.set(key, pair)
  return pair
}

let sheet = null // one canvas for every avatar: the painter copies it at once

function render(emoji, shown, shape, view, look, scale) {
  if (!shape.parts) return null // thinking dots and the like stay plain
  const art = spritesOf(shown, emoji.char, emoji.box, scale)
  if (!art) return null // no such emoji here: the painter shows the plain body
  const b = shape.bounds
  const pivot = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]
  const radius = REACH + Math.hypot(pivot[0] - 50, pivot[1] - 50)
  const size = Math.ceil(2 * radius * scale)
  sheet ??= pen(1, 1) // a plain new canvas is wider than tall
  if (sheet.canvas.width < size) sheet.canvas.width = sheet.canvas.height = size
  sheet.setTransform(1, 0, 0, 1, 0, 0)
  sheet.clearRect(0, 0, size + 2, size + 2) // smoothing reads a pixel past the edge
  const k = size / (2 * radius)
  const [ox, oy] = [(radius - pivot[0]) * k, (radius - pivot[1]) * k]
  /** Draw on the plane at depth z, in viewBox units. */
  const onPlane = z => {
    const o = projectPoint(view, [0, 0, z], pivot), x = projectPoint(view, [1, 0, z], pivot), y = projectPoint(view, [0, 1, z], pivot)
    sheet.setTransform((x[0] - o[0]) * k, (x[1] - o[1]) * k, (y[0] - o[0]) * k, (y[1] - o[1]) * k, ox + o[0] * k, oy + o[1] * k)
  }
  // Far to near. Enough layers that the edge has no gaps.
  const tilt = Math.hypot(view.sY, view.sP)
  const layers = Math.max(2, Math.min(28, Math.ceil(2 * HALF * tilt * k * 0.8)))
  const near = view.facing >= 0 ? 1 : -1
  for (let i = 0; i <= layers; i++) {
    onPlane(near * HALF * ((2 * i) / layers - 1))
    sheet.drawImage(i === layers ? art.face : art.edge, 50 - REACH, 50 - REACH, 2 * REACH, 2 * REACH)
  }
  if (emoji.eyes && view.facing > 0.05) {
    sheet.lineCap = sheet.lineJoin = 'round'
    for (const { mark, dx, dy } of look.eyes) {
      onPlane(HALF)
      sheet.translate(dx, dy)
      // A light rim, so they read on any picture.
      sheet.save()
      sheet.fillStyle = sheet.strokeStyle = '#fff'
      for (let a = 0; a < 12; a++) {
        sheet.save()
        sheet.translate(Math.cos((a * Math.PI) / 6) * 1.5, Math.sin((a * Math.PI) / 6) * 1.5)
        paintEye(sheet, mark)
        sheet.restore()
      }
      sheet.restore()
      sheet.fillStyle = sheet.strokeStyle = '#151515'
      paintEye(sheet, mark)
    }
  }
  return { canvas: sheet.canvas, x: 0, y: 0, size, cx: pivot[0], cy: pivot[1], radius }
}

const materials = new Map()

/** The finish for a look's emoji, for what the agent is doing. The same emoji gives the same object. */
export function emojiMaterial(emoji, state) {
  const shown = expression(emoji.char, state)
  const key = `${shown}|${JSON.stringify(emoji)}`
  let material = materials.get(key)
  if (!material) {
    // Its drawing is copied from a square around the body; the margin keeps hats and sparkles inside the bitmap.
    material = { id: `emoji:${key}`, margin: 8, render: (shape, view, look, scale) => render(emoji, shown, shape, view, look, scale) }
    if (materials.size > 200) materials.clear()
    materials.set(key, material)
  }
  return material
}

/** One still picture of a look's emoji, `size` pixels square. */
export function emojiPicture(look, size) {
  const surface = mountCanvas(document.createElement('div'), 'still', look.definition, undefined)
  const ctx = pen(size, size)
  const css = size / (window.devicePixelRatio || 1)
  paintCanvas(surface, liveFrame(look.definition, { color: look.color, size: css, state: 'idle', mood: 'neutral', reducedMotion: true }), css, look.color, '#151515', emojiMaterial(look.emoji, 'idle'))
  ctx.drawImage(surface.canvas, surface.left, surface.top)
  releaseCanvas(surface)
  return ctx.canvas
}
