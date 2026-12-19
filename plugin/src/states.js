/** What each agent is doing (idle, thinking, working, waiting, blocked, done), from the gateway's own events. */
import { host } from '@hermes/plugin-sdk'

const DONE_HOLD_MS = 6000

export const norm = name => (String(name ?? '').trim() || 'default').toLowerCase()

/** agentId → { state, mood } */
export const live = new Map()
/** called as (agentId, { state, mood }) on every change */
const listeners = new Set()
const sessionOwner = new Map()
const doneTimers = new Map()

function agentForEvent(event) {
  const sid = event.session_id
  const focusedId = host.state.focusedSessionId.get()
  if (sid && sid === focusedId) {
    const owner = norm(host.state.profile.get())
    sessionOwner.set(sid, owner)
    return owner
  }
  if (sid && sessionOwner.has(sid)) return sessionOwner.get(sid)
  if (event.profile) return norm(event.profile)
  return sid ? null : norm(host.state.profile.get())
}

const STATE_FOR = {
  'message.start': 'thinking',
  'thinking.delta': 'thinking',
  'reasoning.delta': 'thinking',
  'message.delta': 'thinking',
  'tool.start': 'working',
  'tool.generating': 'working',
  'tool.progress': 'working',
  'tool.complete': 'thinking',
  'approval.request': 'blocked',
  'sudo.request': 'blocked',
  'secret.request': 'blocked',
  'clarify.request': 'waiting',
  'approval.settled': 'thinking',
  'approval.cancelled': 'thinking',
  'clarify.settled': 'thinking',
  'message.complete': 'done',
  'turn.error': 'idle',
  error: 'idle'
}

export function setState(agentId, state, mood = 'neutral', why = '') {
  const prev = live.get(agentId)
  if (prev && prev.state === state && prev.mood === mood) return
  live.set(agentId, { state, mood })
  clearTimeout(doneTimers.get(agentId))
  if (state === 'done') {
    doneTimers.set(agentId, setTimeout(() => setState(agentId, 'idle', 'neutral', 'done-hold'), DONE_HOLD_MS))
  }
  console.debug(`[hermes-avatar] ${agentId}: ${prev?.state ?? 'idle'} → ${state}${why ? ` (${why})` : ''}`)
  document.dispatchEvent(new CustomEvent('hermes-avatar:state', { detail: { agent: agentId, state, mood, why } }))
  listeners.forEach(fn => fn(agentId, { state, mood }))
}

export function onState(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** → { agentId, state, mood } for an event that changes what an agent is doing, else null. */
export function readEvent(event) {
  let state = STATE_FOR[event.type]
  if (!state || event.replayed) return null
  // A turn that ends in error/failed/interrupted still emits message.complete: not a happy "done".
  const status = event.payload?.status ?? event.status
  if (event.type === 'message.complete' && status && status !== 'complete') state = 'idle'
  const agentId = agentForEvent(event)
  return agentId && { agentId, state, mood: state === 'done' ? 'happy' : 'neutral' }
}

/** Busy flag as a backstop: a turn that ends without message.complete (stop, error) goes idle. */
export const followBusy = () =>
  host.state.busy.subscribe?.(busy => {
    const agentId = norm(host.state.profile.get())
    const cur = live.get(agentId)?.state ?? 'idle'
    if (busy && cur === 'idle') setState(agentId, 'thinking', 'neutral', 'busy')
    if (!busy && (cur === 'thinking' || cur === 'working')) setState(agentId, 'idle', 'neutral', 'not busy')
  })

export const stopTimers = () => doneTimers.forEach(t => clearTimeout(t))
