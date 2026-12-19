/**
 * The picture Customize saves: a short idle loop of the look, in its own finish. Places that cannot run this plugin,
 * such as the phone app and notifications, show it as it is. Browsers that cannot write WebP get a still.
 */
import { mountCanvas, paintCanvas, releaseCanvas } from '../../vendor/open-bot-avatar/src/dom/paint.ts'
import { liveFrame, renderAvatarSvg } from '../../vendor/open-bot-avatar/src/render.ts'

const FPS = 10

const numbers = svg => (svg.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)

/** The length between 2 and 3.2 seconds that ends nearest to where it began, so the loop has no jump. */
function loopSeconds(definition) {
  const at = time => numbers(renderAvatarSvg(definition, { state: 'idle', mood: 'neutral', time }))
  const first = at(0)
  let best = { seconds: 2.5, off: Infinity }
  for (let frames = 2 * FPS; frames <= 3.2 * FPS; frames++) {
    const pose = at(frames / FPS)
    if (pose.length !== first.length) continue
    const off = pose.reduce((sum, v, i) => sum + Math.abs(v - first[i]), 0)
    if (off < best.off) best = { seconds: frames / FPS, off }
  }
  return best.seconds
}

const u24 = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255]
const ascii = s => Array.from(s, c => c.charCodeAt(0))

function chunk(name, ...parts) {
  const size = parts.reduce((n, p) => n + p.length, 0)
  return [Uint8Array.from([...ascii(name), ...u24(size), size >>> 24]), ...parts, new Uint8Array(size % 2)]
}

const join = parts => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** The image data of a one-picture WebP file: its ALPH and VP8 or VP8L chunks. */
function imageChunks(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.length)
  const out = []
  for (let at = 12; at + 8 <= file.length; ) {
    const name = String.fromCharCode(...file.subarray(at, at + 4))
    const end = at + 8 + view.getUint32(at + 4, true)
    if (name === 'ALPH' || name === 'VP8 ' || name === 'VP8L') out.push(file.subarray(at, end + ((end - at) % 2)))
    at = end + ((end - at) % 2)
  }
  return out
}

/** Join same-sized WebP files into one that plays them in a loop. */
function animate(files, size, ms) {
  const box = [...u24(size - 1), ...u24(size - 1)]
  const body = join([
    Uint8Array.from(ascii('WEBP')),
    ...chunk('VP8X', Uint8Array.from([0x12, 0, 0, 0, ...box])), // animated, with transparency
    ...chunk('ANIM', new Uint8Array(6)), // forever
    ...files.flatMap(file => chunk('ANMF', Uint8Array.from([0, 0, 0, 0, 0, 0, ...box, ...u24(ms), 2]), ...imageChunks(file))) // each replaces the last
  ])
  return join([Uint8Array.from([...ascii('RIFF'), ...u24(body.length), body.length >>> 24]), body])
}

const bytesOf = url => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0))

/**
 * @param {{ definition: object, color: string, eyeColor: string }} look
 * @param {{ material: unknown, size: number, backdrop?: string | null }} options `backdrop`: a colour behind the character
 * @returns {Promise<string>} a data URL
 */
export async function pictureOf(look, { material, size, backdrop }) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  const css = size / (window.devicePixelRatio || 1)
  const surface = mountCanvas(document.createElement('div'), 'picture', look.definition, undefined)
  const draw = (time, type) => {
    const frame = liveFrame(look.definition, { color: look.color, eyeColor: look.eyeColor, size: css, state: 'idle', mood: 'neutral', time, reducedMotion: time === null })
    paintCanvas(surface, frame, css, look.color, look.eyeColor, material)
    pen.setTransform(1, 0, 0, 1, 0, 0)
    pen.clearRect(0, 0, size, size)
    if (backdrop) {
      pen.fillStyle = backdrop
      pen.fillRect(0, 0, size, size)
      pen.setTransform(0.84, 0, 0, 0.84, size * 0.08, size * 0.08) // the round crop takes the corners
    }
    pen.drawImage(surface.canvas, surface.left, surface.top)
    return canvas.toDataURL(type, 0.65)
  }
  try {
    const still = draw(null, 'image/webp')
    if (!still.startsWith('data:image/webp')) return still // Safari writes PNG
    const frames = Math.round(loopSeconds(look.definition) * FPS)
    const files = []
    for (let i = 0; i < frames; i++) {
      files.push(bytesOf(draw(i / FPS, 'image/webp')))
      if (i % 8 === 7) await new Promise(done => setTimeout(done)) // keep the window responsive
    }
    const file = animate(files, size, Math.round(1000 / FPS))
    let bin = ''
    for (let i = 0; i < file.length; i += 8192) bin += String.fromCharCode(...file.subarray(i, i + 8192))
    const moving = `data:image/webp;base64,${btoa(bin)}`
    const check = new Image()
    check.src = moving
    return await check.decode().then(() => moving, () => still)
  } finally {
    releaseCanvas(surface)
  }
}
