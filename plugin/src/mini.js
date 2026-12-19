/**
 * The Avatars mini app: every agent as a big live face, full screen. Tap one to customize it, or open its chat.
 * It is part of the Hermes web page, so it uses the same sign-in. `?avatars` in the address opens it at once, which
 * makes it work from a phone's home screen; `?avatars=<agent>` goes straight to that agent's Customize.
 */
import { AgentOrb, atom, Codicon, defaultAgentDisplayName, host, PALETTE_AREA, ROUTES_AREA, SIDEBAR_NAV_AREA, TITLEBAR_AREAS, useQuery, useValue } from '@hermes/plugin-sdk'
import { useEffect, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const PATH = '/avatars-app'
const WATCH_MS = 2500
const PARAM = 'avatars'

/** null while closed, else { agent }: the one being customized, or null for the grid */
const $open = atom(null)

const css = `
.ham{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:var(--ui-chat-surface-background,var(--background));color:var(--ui-text-primary);-webkit-app-region:no-drag}
.ham-head{display:flex;align-items:center;flex:none;padding:max(14px,env(safe-area-inset-top)) 12px 6px 20px}
.ham-head h1{flex:1;margin:0;font-size:26px;font-weight:700;letter-spacing:-.02em}
.ham button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.ham-round{display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:50%;background:none}
.ham-round:hover{background:color-mix(in srgb,currentColor 8%,transparent)}
.ham-grid{flex:1;min-height:0;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));align-content:start;gap:10px;padding:8px 14px calc(20px + env(safe-area-inset-bottom));scrollbar-width:thin}
.ham-tile{position:relative;border-radius:22px;background:color-mix(in srgb,currentColor 5%,transparent)}
.ham-tile[data-busy]{background:color-mix(in srgb,currentColor 10%,transparent)}
.ham-face{display:flex;flex-direction:column;align-items:center;width:100%;padding:22px 10px 16px;border:0;border-radius:22px;background:none}
.ham-orb{position:relative;display:block;width:92px;height:92px;margin-bottom:12px;pointer-events:none}
.ham-name{max-width:100%;font-size:15px;font-weight:600;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ham-state{font-size:13px;line-height:18px;color:var(--ui-text-secondary)}
.ham-tile[data-busy] .ham-state{color:var(--ui-text-primary)}
.ham-chat{position:absolute;top:2px;right:2px;color:var(--ui-text-secondary)!important}
.ham-panel{flex:1;min-height:0;width:100%;max-width:480px;margin:0 auto;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
.ham-note{grid-column:1/-1;padding:24px 8px;color:var(--ui-text-secondary);font-size:14px}
.ham button:focus-visible{outline:2px solid #3b9dff;outline-offset:-2px}
`

const SAYS = { thinking: 'Thinking…', working: 'Working…', waiting: 'Has a question', blocked: 'Needs your OK', done: 'Done!' }

/** `react-dom` is not offered to runtime plugins; this is the element `createPortal` returns. */
const portal = (children, el) => ({ $$typeof: Symbol.for('react.portal'), key: null, children, containerInfo: el, implementation: null })

const nameOf = a => a.display_name || (a.is_default ? defaultAgentDisplayName('default') : a.name)
const chatsOf = a => [a.canonical_session, a.last_session].filter(Boolean).flatMap(s => [s.id, s.resolved_id]).filter(Boolean)

function close() {
  $open.set(null)
  const url = new URL(location.href)
  if (url.searchParams.has(PARAM)) {
    url.searchParams.delete(PARAM)
    history.replaceState(history.state, '', url)
  }
}

function openChat(agent) {
  close()
  const chat = agent.canonical_session ?? agent.last_session
  Promise.resolve(chat
    ? host.openSession(chat.resolved_id || chat.id, { intent: 'in-place', profile: agent.name, forceResume: true, awaitHydration: true, hydrationTimeoutMs: 60000, retryHydrationTimeoutOnce: true })
    : host.newChat(agent.name)
  ).catch(error => host.notifyError(error, 'Could not open that chat'))
}

/**
 * This window only hears about chats it has open. While the mini app shows, also ask the gateway which chats are
 * running, so a turn started on the phone app or another computer moves the face here too.
 */
function useWatch(agents, states, refresh) {
  const [held] = useState(() => new Map()) // agent → the state this put there
  const [tries] = useState(() => new Map()) // a running chat no agent lists yet → how often the list was asked again
  useEffect(() => {
    if (!agents?.length) return
    let stopped = false
    let timer = 0
    const look = async () => {
      if (document.visibilityState === 'visible' && host.state.gateway.get() === 'open') {
        try {
          const { sessions } = await host.request('session.active_list', {})
          if (stopped) return
          const now = new Map(sessions.map(s => [s.session_key, s.status]))
          const known = new Set(agents.flatMap(chatsOf))
          const fresh = sessions.filter(s => ['working', 'waiting'].includes(s.status) && !known.has(s.session_key) && (tries.get(s.session_key) ?? 0) < 3)
          if (fresh.length) {
            for (const s of fresh) tries.set(s.session_key, (tries.get(s.session_key) ?? 0) + 1)
            refresh()
          }
          for (const agent of agents) {
            const id = states.norm(agent.name)
            const found = chatsOf(agent).map(chat => now.get(chat))
            const want = found.includes('waiting') ? 'waiting' : found.includes('working') ? 'working' : null
            const current = states.get(id)
            // Events from an open chat say more than this does (thinking, blocked): leave those alone.
            if (want && (current === 'idle' || current === 'done' || held.get(id) === current)) {
              if (current !== want) states.set(id, want, 'neutral', 'running elsewhere')
              held.set(id, want)
            } else if (!want && held.has(id)) {
              if (current === held.get(id)) states.set(id, 'done', 'happy', 'finished elsewhere')
              held.delete(id)
            }
          }
        } catch {
          // an older gateway, or one that is restarting: the open chat's own events still work
        }
      }
      if (!stopped) timer = setTimeout(look, WATCH_MS)
    }
    look()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [agents])
}

function Tile({ agent, connection, states }) {
  const id = states.norm(agent.name)
  const [state, setState] = useState(states.get(id))
  useEffect(() => {
    setState(states.get(id))
    return states.subscribe((who, now) => who === id && setState(now.state))
  }, [id])
  const label = nameOf(agent)
  return jsxs('div', {
    className: 'ham-tile',
    'data-busy': SAYS[state] ? '' : undefined,
    children: [
      jsxs('button', {
        type: 'button',
        className: 'ham-face',
        'aria-label': `Customize ${label}`,
        onClick: () => $open.set({ agent: agent.name }),
        children: [
          jsx('span', { className: 'ham-orb', children: jsx(AgentOrb, { profile: agent.name, connectionId: connection, size: 92 }) }),
          jsx('span', { className: 'ham-name', children: label }),
          jsx('span', { className: 'ham-state', children: SAYS[state] ?? 'Ready' })
        ]
      }),
      jsx('button', { type: 'button', className: 'ham-round ham-chat', 'aria-label': `Chat with ${label}`, title: 'Chat', onClick: () => openChat(agent), children: jsx(Codicon, { name: 'comment', size: '1.1rem' }) })
    ]
  })
}

function App({ panel, states, agent }) {
  const connection = useValue(host.state.connectionId)
  const online = useValue(host.state.gateway) === 'open'
  const { data: agents, error, refetch } = useQuery({
    queryKey: ['hermes-avatar', 'mini', connection],
    queryFn: async () => (await host.request('profiles.list', { include_sessions: true })).profiles,
    enabled: online,
    refetchInterval: 15000
  })
  useWatch(agents, states, refetch)
  useEffect(() => {
    const esc = e => e.key === 'Escape' && ($open.get()?.agent ? $open.set({ agent: null }) : close())
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  if (agent && online) return jsx('div', { className: 'ham-panel', children: jsx('div', { className: 'bl-root', children: panel({ agent, onBack: () => $open.set({ agent: null }) }) }) })
  return [
    jsxs('header', {
      className: 'ham-head',
      children: [jsx('h1', { children: 'Avatars' }), jsx('button', { type: 'button', className: 'ham-round', 'aria-label': 'Close', title: 'Close', onClick: close, children: jsx(Codicon, { name: 'close', size: '1.2rem' }) })]
    }, 'head'),
    jsx('div', {
      className: 'ham-grid',
      children: agents?.length
        ? agents.map(a => jsx(Tile, { agent: a, connection, states }, a.name))
        : jsx('p', { className: 'ham-note', role: 'status', children: error ? 'Could not load your agents. Trying again…' : 'Connecting to Hermes…' })
    }, 'grid')
  ]
}

function Mount(props) {
  const open = useValue($open)
  return open && portal(jsx('div', { className: 'ham', role: 'dialog', 'aria-modal': true, 'aria-label': 'Avatars', children: jsx(App, { ...props, agent: open.agent }) }), document.body)
}

/** What "Add to Home Screen" uses for the name. */
function nameForHomeScreen() {
  for (const [name, content] of [['apple-mobile-web-app-title', 'Avatars'], ['apple-mobile-web-app-capable', 'yes'], ['mobile-web-app-capable', 'yes']]) {
    if (document.head.querySelector(`meta[name="${name}"]`)) continue
    document.head.append(Object.assign(document.createElement('meta'), { name, content }))
  }
}

/** The sidebar item can only lead to a page: open the app over whatever was showing, and go back to that. */
const Opener = () => {
  useEffect(() => {
    $open.set({ agent: null })
    if (history.state?.idx > 0) history.back()
    else host.navigate('/')
  }, [])
  return null
}

/**
 * @param {object} ctx
 * @param {{ panel: (props: { agent: string, onBack: () => void }) => object, states: { norm: Function, get: (id: string) => string, set: Function, subscribe: Function } }} kit
 *   `panel` draws Customize; `states` is what each agent is doing
 */
export function registerMini(ctx, kit) {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  const asked = new URLSearchParams(location.search).get(PARAM)
  if (asked !== null) {
    nameForHomeScreen()
    $open.set({ agent: asked || null })
  }
  ctx.registerMany([
    { id: 'mini', area: TITLEBAR_AREAS.right, render: () => jsx(Mount, kit) },
    { id: 'mini-page', area: ROUTES_AREA, data: { path: PATH }, render: () => jsx(Opener, {}) },
    { id: 'mini-nav', area: SIDEBAR_NAV_AREA, data: { path: PATH, label: 'Avatars', codicon: 'smiley' } },
    { id: 'mini-open', area: PALETTE_AREA, data: { id: 'hermes-avatar.mini', keywords: ['avatars', 'faces', 'agents', 'mini', 'full screen'], label: 'Open the Avatars app', run: () => $open.set({ agent: null }) } }
  ])
  ctx.onDispose(() => {
    $open.set(null)
    style.remove()
  })
}
