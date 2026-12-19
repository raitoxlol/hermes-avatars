/**
 * A look is { agent, definition, color, eyeColor, material, background?, emoji? }. Customize and the CLI store it inside the
 * agent's own picture, after the image data, where image decoders ignore it. So the one file Hermes
 * already syncs carries everything, and every device running this plugin can draw it live.
 */
const MARK = '\nHAVT1'
const HEX = /^#[0-9a-f]{6}$/i
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE\s,.+-]{1,6000}$/
const TAIL_CHARS = 12288 // base64, a multiple of 4; a look is 1 to 2 KB

/** `emoji` draws look.emoji itself; versions that do not know it draw the same body flat. */
export const MATERIALS = ['flat', 'fluffy', 'glass', 'emoji']

/** Exactly one emoji, however many characters it is joined from. */
const ONE = /^(?:\p{RI}\p{RI}|[0-9#*]\uFE0F?\u20E3|(?=.*[\p{Extended_Pictographic}\p{Emoji_Presentation}])[\p{Emoji}\p{Emoji_Modifier}\u200D\uFE0F\u{E0020}-\u{E007F}]+)$/u

export const isEmoji = s => typeof s === 'string' && s.length <= 32 && ONE.test(s)

const num = (n, lo, hi) => typeof n === 'number' && n >= lo && n <= hi

function checkedEmoji(e) {
  const b = e?.box
  if (!isEmoji(e?.char) || !num(b?.x, 0, 100) || !num(b.y, 0, 100) || !num(b.w, 1, 100) || !num(b.h, 1, 100)) return null
  return { char: e.char, box: { x: b.x, y: b.y, w: b.w, h: b.h }, eyes: e.eyes === true }
}

/** The picture came over the network: accept exactly the known shape and nothing else. */
function checked(x) {
  const d = x?.definition
  const e = d?.eyes
  if (typeof x?.agent !== 'string' || !HEX.test(x.color) || !HEX.test(x.eyeColor)) return null
  if (typeof d?.id !== 'string' || typeof d.name !== 'string' || !PATH.test(d.body?.path ?? '')) return null
  if (!num(e?.x, 0, 100) || !num(e.y, 0, 100) || !num(e.spacing, 0, 100) || !num(e.scale, 0.1, 5)) return null
  const emoji = checkedEmoji(x.emoji)
  return {
    agent: x.agent,
    color: x.color,
    eyeColor: x.eyeColor,
    material: MATERIALS.includes(x.material) && (x.material !== 'emoji' || emoji) ? x.material : 'flat',
    emoji,
    background: HEX.test(x.background?.base) && HEX.test(x.background?.glow) ? { base: x.background.base, glow: x.background.glow } : null,
    definition: { version: 1, id: d.id.slice(0, 64), name: d.name.slice(0, 64), body: { path: d.body.path }, eyes: { x: e.x, y: e.y, spacing: e.spacing, scale: e.scale } }
  }
}

const bytesOf = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0))

export function readLook(src) {
  if (typeof src !== 'string' || !src.startsWith('data:image/')) return null
  try {
    const b64 = src.slice(src.indexOf(',') + 1)
    const tail = new TextDecoder().decode(bytesOf(b64.slice(-TAIL_CHARS)))
    const at = tail.lastIndexOf(MARK)
    return at < 0 ? null : checked(JSON.parse(tail.slice(at + MARK.length)))
  } catch {
    return null
  }
}

export function writeLook(src, look) {
  const comma = src.indexOf(',') + 1
  const all = [bytesOf(src.slice(comma)), new TextEncoder().encode(MARK + JSON.stringify(look))]
  let bin = ''
  for (const part of all) for (let i = 0; i < part.length; i += 8192) bin += String.fromCharCode(...part.subarray(i, i + 8192))
  return src.slice(0, comma) + btoa(bin)
}

/** Dark ink on light bodies, near-white on dark ones (same rule as src/look.mjs). */
export function eyeColorFor(color) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? '#151515' : '#f7f7f2'
}
