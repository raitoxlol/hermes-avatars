// Sound cue, seeded so the same agent always sounds the same. Also bundled into the plugin.

import { between, pick, round1, seededRandom } from './seed.mjs'

const SCALES = {
  major: [0, 2, 4, 7, 9, 12],
  minor: [0, 3, 5, 7, 10, 12],
  lydian: [0, 2, 6, 7, 11, 12]
}

/**
 * A 1-1.6 s cue: 2-4 soft notes from a pentatonic-ish scale and a ringing tail, synthesized in
 * the browser with WebAudio. Parameters only: no audio file ships, so it costs nothing on a phone.
 */
export function chooseSound(persona, seed) {
  const rand = seededRandom(persona, seed, 'sound')
  const scale = SCALES[pick(rand, Object.keys(SCALES))]
  const root = round1(between(rand, 440, 700))
  const count = 2 + Math.floor(rand() * 3)
  const notes = []
  let prev = -1
  for (let i = 0; i < count; i += 1) {
    let step = pick(rand, scale)
    if (step === prev) step = scale[(scale.indexOf(step) + 1) % scale.length]
    prev = step
    notes.push(round1(root * 2 ** (step / 12)))
  }
  const gap = Math.round(between(rand, 0.08, 0.13) * 1000) / 1000
  const tail = Math.round(between(rand, 0.8, 1.2) * 100) / 100
  return {
    wave: pick(rand, ['sine', 'triangle']),
    notes,
    gap,
    tail,
    gain: 0.12,
    duration: Math.round((gap * (count - 1) + tail) * 100) / 100
  }
}
