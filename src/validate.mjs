// The one gate every definition passes, whichever engine produced it: upstream validateAvatar plus
// the same strict checks as upstream's scripts/avatar-validate.ts --strict (face room and seams).

import { analyzeBody, validateAvatar } from '../vendor/open-bot-avatar/src/validate.ts'
import { EYE_BOOST, FACE_ROOM_TARGET, faceRoom } from '../vendor/open-bot-avatar/src/volume.ts'
import { silhouetteSeams } from '../vendor/open-bot-avatar/src/seams.ts'

const r1 = n => Math.round(n * 10) / 10

/**
 * @returns {{ok: true, value: object, report: string} | {ok: false, errors: string[], report?: string}}
 */
export function validateStrict(input) {
  const res = validateAvatar(input)
  if (!res.ok) return { ok: false, errors: res.errors }

  const body = analyzeBody(res.value.body.path)
  const b = body.bounds
  const face = faceRoom(res.value, body)
  const g = face.gaze
  const report =
    `bounds x ${r1(b.minX)}..${r1(b.maxX)} y ${r1(b.minY)}..${r1(b.maxY)}, area ${body.area}; ` +
    `face: eyes drawn ${face.boost}x, clearance ${face.clearance}, gaze L${g.left} R${g.right} U${g.up} D${g.down}`
  const errors = []
  if (!face.ok) {
    errors.push(
      `face room below target: drawn eyes need ${EYE_BOOST}x size, >= ${FACE_ROOM_TARGET} units clearance and full gaze. ` +
        'Enlarge the part that carries the eyes (thicker, wider), or move the eyes to its calm center; do not shrink the eyes.'
    )
  }
  const seams = silhouetteSeams(body.polys)
  if (seams.length) {
    const where = seams
      .map(s => `${s.side} at ${s.side === 'left' || s.side === 'right' ? 'y' : 'x'} ${r1(s.at)} (${r1(Math.abs(s.size))} units)`)
      .join(', ')
    errors.push(
      `small silhouette steps where parts meet: ${where}. Make each join a clear step (about 3 units or more) ` +
        'or a smooth, flush continuation with the rounded corners buried inside the neighboring part.'
    )
  }
  return errors.length ? { ok: false, errors, report } : { ok: true, value: res.value, report }
}

/** Pull one JSON object out of model output: a ```json fence, else the outermost {...}. */
export function extractJson(text) {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
  const src = fenced ? fenced[1] : text
  const start = src.indexOf('{')
  const end = src.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('no JSON object in model output')
  return JSON.parse(src.slice(start, end + 1))
}
