/**
 * Live avatars. Hermes draws an agent's picture as `<img class="portal-agent-orb-photo">`. When that
 * picture carries a look (see look.js), this mounts the live open-bot-avatar renderer over it and
 * drives its state from the gateway's own events. Without this plugin the plain picture still shows.
 */

import { atom, host, ListRow, SegmentedControl, setPortalAgentAvatar, ToggleRow, useValue } from '@hermes/plugin-sdk'
import { jsx, jsxs } from 'react/jsx-runtime'

import { mountAvatar } from '../../vendor/open-bot-avatar/src/dom/index.ts'
import { Customize, customizeCss, materialOf } from './customize.js'
import { readLook } from './look.js'
import { chooseSound } from '../../src/sound.mjs'

const TAG = '[hermes-avatar]'
const PHOTO = 'img.portal-agent-orb-photo'
/** Live canvases at once; past this, orbs keep the animated WebP (cheap on phones). */
const MAX_LIVE = matchMedia('(pointer: coarse)').matches ? 6 : 24
/** Smaller orbs (sidebar dots) keep the WebP: a canvas loop per 16px dot is not worth it. */
const MIN_LIVE_PX = 14
const DONE_HOLD_MS = 6000

/** Marks an orb whose avatar has no backdrop: Hermes' own white disc, rim and round crop come off. */
const BARE = 'data-hermes-avatar-bare'
const BARE_CSS = `.portal-agent-orb[${BARE}]{background:none!important;overflow:visible!important;border-radius:0!important;box-shadow:none!important;clip-path:none!important}
.portal-agent-orb[${BARE}]::after{content:none!important}
.portal-agent-orb[${BARE}]>.portal-agent-orb-photo{border-radius:0!important;object-fit:contain!important;transform:scale(1.24)}
.portal-overview-orb:has(>.portal-agent-orb[${BARE}]){overflow:visible!important;box-shadow:none!important;border-color:transparent!important}
.portal-overview-orb:has(>.portal-agent-orb[${BARE}])::after{content:none!important}`

const fingerprintOf = src => (typeof src === 'string' ? `${src.length}:${src.slice(23, 87)}:${src.slice(-64)}` : '')

/** picture fingerprint → { agentId, look }, or null for a picture without a look. */
const known = new Map()

/** agent → what it wears now. Some parts of Hermes keep showing a picture that was since replaced. */
const worn = new Map()

/** Who a picture shows, from the look stored inside it. */
function lookup(src) {
  const fp = fingerprintOf(src)
  if (!known.has(fp)) {
    const look = readLook(src)
    known.set(fp, look && { agentId: look.agent, look })
  }
  return known.get(fp)
}

const wear = (agentId, image) => worn.set(agentId, image ? lookup(image) : null)

function identify(img) {
  const who = lookup(img.getAttribute('src'))
  return who && (worn.get(who.agentId) ?? who)
}

const norm = name => (String(name ?? '').trim() || 'default').toLowerCase()

// ---- sound -----------------------------------------------------------------------------------

let audio = null

function audioContext() {
  if (!audio) {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return null
    audio = new Ctx()
  }
  return audio
}

/** Each agent's own cue, always the same for its name: a few soft notes, scheduled once on the audio thread. */
function playCue(agentId, why, prefs) {
  if (prefs.get().sound === 'off') return
  if (why === 'reply' && prefs.get().sound !== 'tap+reply') return
  const ctx = audioContext()
  if (!ctx) return
  if (why === 'reply' && ctx.state !== 'running') {
    // Autoplay policy: an AudioContext stays suspended until a user gesture. A reply is not one.
    console.info(`${TAG} reply cue skipped: AudioContext is ${ctx.state} (autoplay policy; tap an avatar once to allow cues)`)
    return
  }
  const cue = chooseSound(agentId, '0')
  const start = () => {
    const t0 = ctx.currentTime + 0.02
    const out = ctx.createGain()
    out.gain.value = cue.gain ?? 0.12
    out.connect(ctx.destination)
    cue.notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const env = ctx.createGain()
      const at = t0 + i * cue.gap
      const last = i === cue.notes.length - 1
      const len = last ? cue.tail : cue.gap * 2.2
      osc.type = cue.wave
      osc.frequency.setValueAtTime(freq, at)
      env.gain.setValueAtTime(0, at)
      env.gain.linearRampToValueAtTime(1, at + 0.012)
      env.gain.exponentialRampToValueAtTime(0.001, at + len)
      osc.connect(env).connect(out)
      osc.start(at)
      osc.stop(at + len + 0.05)
    })
  }
  if (ctx.state === 'running') start()
  else ctx.resume().then(start, err => console.warn(`${TAG} audio blocked:`, err))
}

// ---- state from the gateway stream ----------------------------------------------------------

/** agentId → { state, mood } */
const live = new Map()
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

function setState(agentId, state, mood = 'neutral', why = '') {
  const prev = live.get(agentId)
  if (prev && prev.state === state && prev.mood === mood) return
  live.set(agentId, { state, mood })
  clearTimeout(doneTimers.get(agentId))
  if (state === 'done') {
    doneTimers.set(agentId, setTimeout(() => setState(agentId, 'idle', 'neutral', 'done-hold'), DONE_HOLD_MS))
  }
  console.debug(`${TAG} ${agentId}: ${prev?.state ?? 'idle'} → ${state}${why ? ` (${why})` : ''}`)
  document.dispatchEvent(new CustomEvent('hermes-avatar:state', { detail: { agent: agentId, state, mood, why } }))
  for (const m of mounts.values()) {
    if (m.agentId !== agentId) continue
    m.avatar.update({ state, mood })
  }
}

// ---- mounting over the orb photo ------------------------------------------------------------

/** img element → { who, agentId, avatar, layer } */
const mounts = new Map()

function liveCount() {
  return mounts.size
}

function mountOn(img, who, prefs) {
  const { agentId, look: a } = who
  const orb = img.closest('[data-slot="agent-orb"]') ?? img.parentElement
  if (!orb) return
  const box = orb.getBoundingClientRect()
  if (box.width < MIN_LIVE_PX) return // also 0: a hidden list must not use up the live slots
  if (liveCount() >= MAX_LIVE) return
  const layer = document.createElement('span')
  layer.dataset.hermesAvatar = agentId
  layer.style.cssText =
    'position:absolute;inset:0;display:block;' +
    (a.background
      ? `border-radius:inherit;overflow:hidden;background:radial-gradient(circle at 50% 42%, ${a.background.glow}, ${a.background.base} 62%);`
      : '') +
    'pointer-events:auto;touch-action:manipulation'
  const stage = document.createElement('span')
  stage.style.cssText = `position:absolute;inset:${a.background ? '4%' : '-12%'};display:block`
  layer.appendChild(stage)
  if (getComputedStyle(orb).position === 'static') orb.style.position = 'relative'
  orb.appendChild(layer)
  const s = live.get(agentId) ?? { state: 'idle', mood: 'neutral' }
  const avatar = mountAvatar(stage, {
    definition: a.definition,
    color: a.color,
    eyeColor: a.eyeColor,
    material: materialOf(a.material),
    state: s.state,
    mood: s.mood,
    label: '',
    reducedMotion: 'system'
  })
  layer.addEventListener('pointerup', () => playCue(agentId, 'tap', prefs))
  img.style.visibility = 'hidden'
  mounts.set(img, { who, agentId, avatar, layer })
}

function unmount(img) {
  const m = mounts.get(img)
  if (!m) return
  m.avatar.destroy()
  m.layer.remove()
  img.style.visibility = ''
  mounts.delete(img)
}

function scan(prefs) {
  for (const img of [...mounts.keys()]) {
    if (!img.isConnected || !img.parentElement.getClientRects().length || identify(img) !== mounts.get(img).who) unmount(img)
  }
  const isLive = prefs.get().live !== false
  for (const img of document.querySelectorAll(PHOTO)) {
    if (mounts.has(img)) continue
    const who = identify(img)
    img.parentElement.toggleAttribute(BARE, !!who && !who.look.background)
    if (who && isLive) mountOn(img, who, prefs)
  }
}

// ---- prompts the event tap can miss --------------------------------------------------------
// clarify.request did not show up on the plugin event tap in live runs (approval.request does), and
// neither is replayed after a reload, so "waiting" and "blocked" are also read from the live cards.
const LIVE_CLARIFY = 'form[data-clarify-batch]:not([data-clarify-batch-preview])'
const LIVE_APPROVAL = '[data-slot="tool-approval-card"], [data-slot="sudo-card"], [data-slot="secret-card"]'
const promptHeld = new Map() // agentId → 'waiting' | 'blocked' that the cards put there

function syncPromptState(agentId, busy) {
  if (!agentId) return
  const want = document.querySelector(LIVE_APPROVAL) ? 'blocked' : document.querySelector(LIVE_CLARIFY) ? 'waiting' : null
  const held = promptHeld.get(agentId)
  if (want && want !== held) {
    promptHeld.set(agentId, want)
    setState(agentId, want, 'neutral', want === 'blocked' ? 'approval card' : 'clarify card')
  } else if (!want && held) {
    promptHeld.delete(agentId)
    if (live.get(agentId)?.state === held) setState(agentId, busy ? 'thinking' : 'idle', 'neutral', 'prompt answered')
  }
}

// ---- pictures from the server ---------------------------------------------------------------

/** Hermes keeps the first picture it saw of an agent until it restarts. Bring this window up to date. */
async function refreshPictures() {
  const connection = host.state.connectionId.get()
  const { profiles } = await host.request('profiles.list', { include_sessions: false })
  for (const { name, has_avatar } of profiles) {
    if (!has_avatar) continue
    const asset = await host.request('profiles.get_asset', { name, asset: 'avatar' })
    if (host.state.connectionId.get() !== connection) return
    if (!asset?.found) continue
    wear(name, asset.data)
    setPortalAgentAvatar(name, { image: asset.data }, connection)
  }
}

// ---- plugin ---------------------------------------------------------------------------------

export function registerAvatars(ctx) {
  const prefs = atom({ sound: 'tap', live: true, ...ctx.storage.get('prefs', {}) })
  const updatePrefs = patch => {
    prefs.set({ ...prefs.get(), ...patch })
    ctx.storage.set('prefs', prefs.get())
    schedule()
  }

  const style = document.createElement('style')
  style.textContent = BARE_CSS + customizeCss
  document.head.appendChild(style)

  let queued = false
  const schedule = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      scan(prefs)
      syncPromptState(norm(host.state.profile.get()), host.state.busy.get())
    })
  }
  const observer = new MutationObserver(schedule)
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'data-clarify-batch-preview'] })
  ctx.setInterval(schedule, 3000) // resize/visibility changes that do not mutate the DOM
  schedule()

  let refreshed = false
  const refreshOnce = () => {
    if (refreshed || host.state.gateway.get() !== 'open') return
    refreshed = true
    refreshPictures().catch(err => console.warn(`${TAG} could not refresh pictures:`, err))
  }
  const unGateway = host.state.gateway.subscribe(refreshOnce)

  const recent = [] // last few gateway events, for window.__hermesAvatar.events()
  ctx.onEvent('*', event => {
    recent.push({ type: event.type, sid: event.session_id ?? null, profile: event.profile ?? null, replayed: !!event.replayed, status: event.payload?.status })
    if (recent.length > 80) recent.shift()
    let next = STATE_FOR[event.type]
    if (!next || event.replayed) return
    // A turn that ends in error/failed/interrupted still emits message.complete: not a happy "done".
    const status = event.payload?.status ?? event.status
    if (event.type === 'message.complete' && status && status !== 'complete') next = 'idle'
    const agentId = agentForEvent(event)
    if (!agentId) return
    if (promptHeld.has(agentId) && next !== 'done' && next !== 'idle') return
    if (event.type === 'message.start') playCue(agentId, 'reply', prefs)
    setState(agentId, next, next === 'done' ? 'happy' : 'neutral', event.type)
  })

  // Busy flag as a backstop: a turn that ends without message.complete (stop, error) goes idle.
  const unBusy = host.state.busy.subscribe?.(busy => {
    const agentId = norm(host.state.profile.get())
    const cur = live.get(agentId)?.state ?? 'idle'
    if (busy && cur === 'idle') setState(agentId, 'thinking', 'neutral', 'busy')
    if (!busy && (cur === 'thinking' || cur === 'working')) setState(agentId, 'idle', 'neutral', 'not busy')
  })

  // Debug/automation door (tests, screenshots): window.__hermesAvatar.
  window.__hermesAvatar = {
    /** The Customize panel, shown by the sidebar. */
    Customize: props => jsx(Customize, { ...props, onWear: wear }),
    refreshPictures,
    mounts: () => [...mounts.values()].map(m => ({ agent: m.agentId, state: live.get(m.agentId)?.state ?? 'idle' })),
    state: id => live.get(id) ?? { state: 'idle', mood: 'neutral' },
    setState: (id, state, mood) => setState(id, state, mood, 'manual'),
    play: (id, why = 'tap') => playCue(id, why, prefs),
    audioState: () => audio?.state ?? 'none',
    events: () => recent.slice()
  }

  ctx.onDispose(() => {
    observer.disconnect()
    style.remove()
    document.querySelectorAll(`[${BARE}]`).forEach(orb => orb.removeAttribute(BARE))
    unBusy?.()
    unGateway()
    for (const img of [...mounts.keys()]) unmount(img)
    doneTimers.forEach(t => clearTimeout(t))
    delete window.__hermesAvatar
    audio?.close?.()
    audio = null
  })

  ctx.registerSettingsPage?.({
    id: 'settings',
    title: 'Hermes Avatar Engine',
    icon: 'smiley',
    render: function AvatarSettings() {
      const { live: on, sound } = useValue(prefs)
      return jsxs('div', {
        className: 'flex flex-col gap-3',
        children: [
          jsx(ToggleRow, {
            checked: on !== false,
            label: 'Live avatars',
            description: 'Draw agents with an engine avatar live, reacting to what they are doing. Off keeps the looping image.',
            onChange: v => updatePrefs({ live: v })
          }),
          jsx(ListRow, {
            title: 'Sound cue',
            description: 'Tap plays the agent\u2019s cue. Browsers block sound until you tap once, so a reply cue only plays after that.',
            action: jsx(SegmentedControl, {
              value: sound,
              sizing: 'content',
              onChange: v => updatePrefs({ sound: v }),
              options: [
                { id: 'off', label: 'Muted' },
                { id: 'tap', label: 'On tap' },
                { id: 'tap+reply', label: 'Tap + reply' }
              ]
            })
          })
        ]
      })
    }
  })
}
