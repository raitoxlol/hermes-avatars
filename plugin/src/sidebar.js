/**
 * A messenger-style sidebar for the Hermes desktop app.
 *
 * One row per agent (face, name, last message, age). Clicking a row opens that agent's main chat.
 * Right-click a row for its menu (pin, hide, mark unread, settings...), drag it to reorder, and
 * Cmd/Ctrl-click or middle-click to open in a new tab. Older chats are tucked behind the row's history button. "All chats" brings the stock list back.
 *
 * It draws inside the stock Chats sidebar and hides the stock list with CSS while it is showing, so
 * width, collapse, shortcuts and the phone sheet stay Hermes' own. If an update renames that
 * sidebar, nothing is hidden and the stock list simply shows again.
 */
import {
  AgentOrb, atom, Codicon, ConfirmDialog, ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator,
  ContextMenuTrigger, defaultAgentDisplayName, host, PALETTE_AREA,
  TITLEBAR_AREAS, useQuery, useValue
} from '@hermes/plugin-sdk'
import { useEffect, useMemo, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const SIDEBAR = '[data-tour="sessions-sidebar"]'
const ON = 'data-bot-list'
const POLL_MS = 15000 // reading every agent's last message can take the gateway seconds
const HISTORY_LIMIT = 500 // the host's own maximum
/** Runs nobody sat and typed: shown only on request, or they bury the real chats. */
const AUTOMATED = new Set(['acp', 'cli', 'codex-handoff', 'codex-verify', 'cron', 'kanban', 'oneshot', 'subagent', 'tool', 'webhook'])

const css = `
[${ON}]{position:relative}
[${ON}]>:not(.bl-root){display:none!important}
.bl-root{display:flex;flex-direction:column;height:100%;min-height:0;width:100%;color:var(--ui-text-primary)}
.bl-head{display:flex;align-items:center;gap:4px;padding:14px 12px 8px 18px;-webkit-app-region:drag}
.bl-head h2{flex:1;min-width:0;margin:0;font-size:17px;font-weight:600;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bl-head>*:not(h2){-webkit-app-region:no-drag}
.bl-icon{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:8px;border:0;background:none;color:var(--ui-text-secondary);cursor:pointer;flex:none}
.bl-icon:hover{background:var(--chrome-action-hover);color:var(--ui-text-primary)}
.bl-search{margin:2px 12px 8px;height:34px;border-radius:10px;border:0;padding:0 12px;font:inherit;font-size:13px;background:color-mix(in srgb,currentColor 7%,transparent);color:inherit;outline:none}
.bl-search::placeholder{color:var(--ui-text-secondary);opacity:.8}
.bl-list{flex:1;min-height:0;overflow-y:auto;padding:0 8px 8px;display:flex;flex-direction:column;gap:2px;scrollbar-width:thin}
.bl-row{position:relative;display:flex;align-items:center;border-radius:12px;flex:none}
.bl-row:hover{background:color-mix(in srgb,currentColor 5%,transparent)}
.bl-row[data-active]{background:color-mix(in srgb,currentColor 11%,transparent)}
.bl-open{display:flex;align-items:center;gap:12px;flex:1;min-width:0;padding:9px 10px;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;border-radius:12px}
.bl-face{flex:none;width:40px;height:40px;position:relative;display:block}
.bl-text{flex:1;min-width:0;display:block}
.bl-line{display:flex;align-items:baseline;gap:8px}
.bl-name{flex:1;min-width:0;font-size:14px;font-weight:600;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bl-age{flex:none;font-size:11.5px;color:var(--ui-text-secondary);font-variant-numeric:tabular-nums}
.bl-sub{display:flex;align-items:center;gap:6px;font-size:13px;line-height:18px;color:var(--ui-text-secondary)}
.bl-sub>span:first-child{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bl-row[data-unread] .bl-sub>span:first-child{color:var(--ui-text-primary)}
.bl-dot{flex:none;width:9px;height:9px;border-radius:50%;background:#3b9dff}
.bl-busy{color:var(--ui-text-primary)}
.bl-hist{position:absolute;right:8px;top:50%;transform:translateY(-50%);opacity:0;background:var(--ui-chat-surface-background,var(--background))}
.bl-row:hover .bl-hist,.bl-hist:focus-visible{opacity:1}
.bl-row:hover :is(.bl-age,.bl-dot){visibility:hidden}
@media (hover:none){.bl-hist{position:static;transform:none;opacity:1;background:none;margin-right:6px}.bl-row:hover :is(.bl-age,.bl-dot){visibility:visible}}
.bl-root :is(button,input):focus-visible{outline:2px solid var(--dt-accent,var(--ui-accent,#4cc9ff));outline-offset:-2px}
.bl-chat{display:flex;align-items:baseline;gap:10px;width:100%;padding:9px 12px;border:0;border-radius:10px;background:none;color:inherit;font:inherit;font-size:13.5px;text-align:left;cursor:pointer;flex:none}
.bl-chat:hover{background:color-mix(in srgb,currentColor 5%,transparent)}
.bl-chat[data-active]{background:color-mix(in srgb,currentColor 11%,transparent)}
.bl-chat>span:first-child{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bl-row[data-drop=before]::before,.bl-row[data-drop=after]::before{content:'';position:absolute;left:8px;right:8px;height:2px;border-radius:2px;background:#3b9dff;pointer-events:none}
.bl-row[data-drop=before]::before{top:-2px}
.bl-row[data-drop=after]::before{bottom:-2px}
.bl-row[data-dragging]{opacity:.4}
.bl-row[data-hidden]{opacity:.5}
.bl-pin{flex:none;margin-left:5px;vertical-align:-1px;color:var(--ui-text-secondary)}
.bl-rename{flex:1;min-width:0;height:34px;margin:1px 0;padding:0 11px;border:1px solid #3b9dff;border-radius:10px;background:none;color:inherit;font:inherit;font-size:13.5px;outline:none}
.bl-toggle{flex:none;padding:7px 12px;border:0;border-radius:10px;background:none;color:var(--ui-text-secondary);font:inherit;font-size:12.5px;text-align:left;cursor:pointer}
.bl-toggle:hover{color:var(--ui-text-primary)}
.bl-note{padding:18px 12px;font-size:13px;color:var(--ui-text-secondary)}
.bl-foot{display:flex;padding:6px 8px 10px}
.bl-all{flex:1;display:flex;align-items:center;gap:8px;padding:8px 10px;border:0;border-radius:10px;background:none;color:var(--ui-text-secondary);font:inherit;font-size:13px;cursor:pointer}
.bl-all:hover{background:color-mix(in srgb,currentColor 7%,transparent);color:var(--ui-text-primary)}
.bl-back{flex:none;margin:8px 12px;width:auto}
`

const keyOf = name => (String(name ?? '').trim() || 'default')
const clean = text => String(text ?? '').replace(/^\s*\[SILENT\]\s*$/, 'All quiet').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim()
const age = seconds => (seconds ? shortAge(Date.now() - seconds * 1000) : '')

function shortAge(ms) {
  const min = Math.max(0, Math.floor(ms / 60000))
  if (min < 1) return 'now'
  if (min < 60) return `${min}m`
  if (min < 1440) return `${Math.floor(min / 60)}h`
  if (min < 10080) return `${Math.floor(min / 1440)}d`
  return new Date(Date.now() - ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** `react-dom` is not offered to runtime plugins; this is the element `createPortal` returns. */
const portal = (children, el) => ({ $$typeof: Symbol.for('react.portal'), key: null, children, containerInfo: el, implementation: null })

const icon = (name, label, onClick, className = 'bl-icon') =>
  jsx('button', { type: 'button', className, 'aria-label': label, title: label, onClick, children: jsx(Codicon, { name, size: '1rem' }) })

const $enabled = atom(true)
/** Agent whose look is being changed, or null. The panel itself is customize.js. */
const $customize = atom(null)
/** How the user arranged the list on this device: agent names. `order` is empty until something is dragged. */
const NO_LAYOUT = { order: [], pinned: [], hidden: [] }
/** connection → layout */
const $layout = atom({})
const DRAG = 'application/x-bot-list-agent'
/** The row being dragged; browsers hide drag data until the drop. */
let dragging = null
const customizePanel = () => window.__hermesAvatar?.Customize
/** Agents mid-turn, from the gateway's own events. */
const $busy = atom({})
/** This window has had its one chance to land on the main chat. */
const $landed = atom(false)
/** agent → last activity (s) already looked at. */
const $seen = atom(null)

const report = promise => Promise.resolve(promise).catch(error => host.notifyError(error, 'Could not open that chat'))

/** `rows`: newest first, without empty chats. `sources`: where each listed chat came from, empty ones too. */
async function persistedChats(name, connection, limit) {
  const route = (await host.profileRoutes()).find(x => x.profile === name && x.connectionId === connection)
  const { sessions } = await host.listPersistedSessions(route ?? null, { profile: route?.targetProfile ?? name, limit })
  const at = x => x.last_active || x.started_at || 0
  return { cut: sessions.length >= limit, sources: new Map(sessions.map(x => [x.id, x.source])), rows: sessions.filter(x => x.message_count > 0).sort((a, b) => at(b) - at(a)) }
}

/**
 * Rename, archive or delete a stored chat the way Hermes' own list does: read the chat's revision,
 * then write against it, so an edit made elsewhere meanwhile is refused instead of overwritten.
 * (The gateway's `session.title` only knows chats that are open right now.)
 */
async function editChat(name, connection, id, method, patch = {}) {
  const route = (await host.profileRoutes()).find(x => x.profile === name && x.connectionId === connection)
  const profile = route?.targetProfile ?? name
  const scope = { connectionId: route?.connectionId ?? connection }
  const path = `/api/sessions/${encodeURIComponent(id)}`
  const owner = `profile=${encodeURIComponent(profile)}`
  const { api } = window.hermesDesktop
  const at = await api({ ...scope, path: `${path}/mutation-snapshot?${owner}` })
  if (!at?.exists) throw new Error('That chat no longer exists')
  const identity = { request_id: `bot-list-${Date.now()}-${Math.random().toString(36).slice(2)}`, expected_revision: at.runtime_revision, expected_generation: at.runtime_generation }
  return method === 'DELETE'
    ? api({ ...scope, method, path: `${path}?${owner}&${new URLSearchParams(identity)}` })
    : api({ ...scope, method, path, body: { ...patch, ...identity, profile } })
}

/** agent → { stamp, chat }: the lookup below, reused until that agent does something new. */
const fallbacks = new Map()

/**
 * The chat a row stands for: the agent's permanent "Bot Chat", which Hermes calls canonical. Until
 * that one has messages, the last chat somebody typed in. Never a scheduled or scripted run, which
 * is what `last_session` often is.
 */
async function mainChat({ name, canonical_session: c, last_session: l }, connection) {
  const bot = c && { id: c.resolved_id || c.id, title: c.title, preview: c.preview, last_active: c.last_active, messages: c.live_message_count ?? c.message_count }
  if (bot?.messages) return bot
  if (!l) return bot
  const key = `${connection ?? ''}/${name}`
  const stamp = `${l.id}:${l.last_active}`
  if (fallbacks.get(key)?.stamp !== stamp) {
    const { rows } = await persistedChats(name, connection, HISTORY_LIMIT)
    const typed = rows.find(x => !AUTOMATED.has(x.source))
    fallbacks.set(key, { stamp, chat: typed && { id: typed.id, title: typed.title, preview: l.id === typed.id ? l.preview : typed.preview, last_active: typed.last_active, messages: typed.message_count } })
  }
  return fallbacks.get(key).chat ?? bot
}

const openMain = (agent, intent = 'in-place') =>
  report(agent.chat
    ? host.openSession(agent.chat.id, { intent, profile: agent.name, forceResume: true, awaitHydration: true, expectHistory: agent.chat.messages > 0, hydrationTimeoutMs: 60000, retryHydrationTimeoutOnce: true })
    : host.newChat(agent.name))

/** A right-click menu. Each entry is [icon, label, action], or null for a line; falsy entries are skipped. */
const menu = (trigger, entries, key) =>
  jsxs(ContextMenu, {
    children: [
      jsx(ContextMenuTrigger, { asChild: true, children: trigger }),
      jsx(ContextMenuContent, {
        children: entries.filter(e => e !== false && e !== undefined).map((e, i) =>
          e === null
            ? jsx(ContextMenuSeparator, {}, i)
            : jsxs(ContextMenuItem, { onSelect: e[2], variant: e[3], children: [jsx(Codicon, { name: e[0], size: '1rem' }), jsx('span', { children: e[1] })] }, e[1])
        )
      })
    ]
  }, key)

/** Cmd/Ctrl-click and middle-click mean a new tab, as everywhere else. */
const intentOf = e => (e.metaKey || e.ctrlKey || e.button === 1 ? 'tab' : 'in-place')

const settingsHref = (name, connection) => {
  const query = new URLSearchParams({ agentProfile: name })
  if (connection && connection !== 'local') query.set('connection', connection)
  return `/settings?${query}`
}

function Row({ agent, active, arrange, busy, hidden, loaded, pinned, unread, onHistory }) {
  const [drop, setDrop] = useState(null)
  const [lifted, setLifted] = useState(false)
  const last = agent.chat
  const label = agent.display_name || (agent.is_default ? defaultAgentDisplayName('default') : agent.name)
  const preview = !loaded ? '' : busy ? 'Working…' : clean(last?.preview) || last?.title?.trim() || 'No messages yet'
  const past = () => onHistory({ name: agent.name, label })
  const side = e => {
    const box = e.currentTarget.getBoundingClientRect()
    return e.clientY < box.top + box.height / 2 ? 'before' : 'after'
  }
  const row = jsxs('div', {
    className: 'bl-row',
    draggable: !hidden,
    'data-drop': drop ?? undefined,
    'data-dragging': lifted ? '' : undefined,
    'data-hidden': hidden ? '' : undefined,
    onDragStart: e => {
      dragging = agent.name
      e.dataTransfer.setData(DRAG, agent.name)
      e.dataTransfer.effectAllowed = 'move'
      setLifted(true)
    },
    onDragEnd: () => {
      dragging = null
      setLifted(false)
    },
    onDragOver: e => {
      if (!dragging || dragging === agent.name || hidden) return
      e.preventDefault()
      setDrop(side(e))
    },
    onDragLeave: e => !e.currentTarget.contains(e.relatedTarget) && setDrop(null),
    onDrop: e => {
      if (!dragging || dragging === agent.name || hidden) return
      e.preventDefault()
      setDrop(null)
      arrange.drop(dragging, agent.name, side(e))
    },
    'data-active': active ? '' : undefined,
    'data-unread': unread ? '' : undefined,
    'data-agent': agent.name,
    children: [
      jsxs('button', {
        type: 'button',
        className: 'bl-open',
        'aria-current': active ? 'true' : undefined,
        onClick: e => loaded && openMain(agent, intentOf(e)),
        onAuxClick: e => e.button === 1 && loaded && openMain(agent, 'tab'),
        children: [
          jsx('span', { className: 'bl-face', children: jsx(AgentOrb, { profile: agent.name, connectionId: host.state.connectionId.get(), size: 40 }) }),
          jsxs('span', {
            className: 'bl-text',
            children: [
              jsxs('span', { className: 'bl-line', children: [jsxs('span', { className: 'bl-name', children: [label, pinned && jsx(Codicon, { name: 'pinned', size: '0.75rem', className: 'bl-pin' })] }), jsx('span', { className: 'bl-age', children: age(last?.last_active) })] }),
              jsxs('span', {
                className: 'bl-sub',
                children: [
                  jsx('span', { className: busy ? 'bl-busy' : undefined, children: preview }),
                  unread && jsx('span', { className: 'bl-dot', role: 'img', 'aria-label': 'New message' })
                ]
              })
            ]
          })
        ]
      }),
      icon('history', `Past chats with ${label}`, past, 'bl-icon bl-hist')
    ]
  })
  return menu(row, [
    ['go-to-file', 'Open in new tab', () => loaded && openMain(agent, 'tab')],
    ['add', 'New chat', () => report(host.newChat(agent.name))],
    ['history', 'Past chats', past],
    null,
    !hidden && [pinned ? 'pinned' : 'pin', pinned ? 'Unpin' : 'Pin to top', () => arrange.pin(agent.name, !pinned)],
    !hidden && ['arrow-up', 'Move up', () => arrange.move(agent.name, -1)],
    !hidden && ['arrow-down', 'Move down', () => arrange.move(agent.name, 1)],
    agent.chat && [unread ? 'check' : 'circle-filled', unread ? 'Mark as read' : 'Mark as unread', () => arrange.mark(agent, !unread)],
    null,
    customizePanel() && ['symbol-color', 'Customize avatar', () => $customize.set(agent.name)],
    ['settings-gear', 'Agent settings', () => host.navigate(settingsHref(agent.name, host.state.connectionId.get()))],
    null,
    [hidden ? 'eye' : 'eye-closed', hidden ? 'Show in list' : 'Hide', () => arrange.hide(agent.name, !hidden)]
  ])
}

function History({ agent, onBack }) {
  const [q, setQ] = useState('')
  const [runs, setRuns] = useState(false)
  const focused = useValue(host.state.focusedStoredSessionId)
  const connection = useValue(host.state.connectionId)
  const [renaming, setRenaming] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const { data, isError, isPending, refetch } = useQuery({
    queryKey: ['bot-list', 'history', connection, agent.name],
    queryFn: () => persistedChats(agent.name, connection, HISTORY_LIMIT),
    refetchOnMount: 'always'
  })
  const change = async (id, patch, failed) => {
    try {
      await editChat(agent.name, connection, id, 'PATCH', patch)
    } catch (error) {
      host.notifyError(error, failed)
    }
    await refetch()
  }
  const rename = (s, title) => {
    setRenaming(null)
    if (title && title !== s.title) void change(s.id, { title }, 'Could not rename that chat')
  }
  const needle = q.trim().toLowerCase()
  const all = data?.rows ?? []
  const automated = all.filter(s => AUTOMATED.has(s.source)).length
  const rows = all.filter(s => runs || !AUTOMATED.has(s.source)).filter(s => !needle || `${s.title ?? ''} ${s.preview ?? ''}`.toLowerCase().includes(needle))
  return jsxs('div', {
    className: 'bl-root',
    children: [
      jsxs('div', {
        className: 'bl-head',
        style: { paddingLeft: 8 },
        children: [
          icon('arrow-left', 'Back to agents', onBack),
          jsx('h2', { children: agent.label }),
          customizePanel() && icon('symbol-color', `Customize ${agent.label}`, () => $customize.set(agent.name)),
          icon('add', `New chat with ${agent.label}`, () => report(host.newChat(agent.name)))
        ]
      }),
      jsx('input', { className: 'bl-search', type: 'search', placeholder: 'Search past chats', 'aria-label': 'Search past chats', value: q, onChange: e => setQ(e.target.value) }),
      jsxs('div', {
        className: 'bl-list',
        children: [
          ...rows.map(s => {
            const name = s.title?.trim() || clean(s.preview) || 'Untitled chat'
            const open = intent => report(host.openSession(s.id, { intent, profile: agent.name }))
            if (renaming === s.id)
              return jsx('input', {
                className: 'bl-rename',
                'aria-label': 'Chat name',
                autoFocus: true,
                defaultValue: name,
                onFocus: e => e.target.select(),
                onBlur: e => rename(s, e.target.value.trim()),
                onKeyDown: e => {
                  if (e.nativeEvent.isComposing) return // Enter picks a Japanese candidate, not the name
                  if (e.key === 'Enter') e.currentTarget.blur()
                  if (e.key === 'Escape') setRenaming(null)
                }
              }, s.id)
            // The permanent chat is found by its exact name, so it keeps it, and it stays.
            const main = s.title === 'Bot Chat'
            return menu(
              jsxs('button', {
                type: 'button',
                className: 'bl-chat',
                'data-active': s.id === focused ? '' : undefined,
                onClick: e => open(intentOf(e)),
                onAuxClick: e => e.button === 1 && open('tab'),
                children: [jsx('span', { children: name }), jsx('span', { className: 'bl-age', children: age(s.last_active || s.started_at) })]
              }),
              [
                ['go-to-file', 'Open in new tab', () => open('tab')],
                !main && ['edit', 'Rename', () => setTimeout(() => setRenaming(s.id))], // after the menu gives focus back
                !main && ['archive', 'Archive', () => change(s.id, { archived: true }, 'Could not archive that chat')],
                !main && null,
                !main && ['trash', 'Delete…', () => setDeleting({ id: s.id, name }), 'destructive']
              ],
              s.id
            )
          }),
          rows.length > 0 && data?.cut && jsx('div', { className: 'bl-note', children: 'Older chats are under All chats.' }),
          !rows.length && jsx('div', { className: 'bl-note', children: isPending ? 'Loading…' : isError ? 'Could not load past chats.' : needle ? 'Nothing matches.' : 'No past chats yet.' })
        ]
      }),
      jsx(ConfirmDialog, {
        open: !!deleting,
        onClose: () => setDeleting(null),
        title: 'Delete this chat?',
        description: deleting ? `“${deleting.name}” will be gone for good.` : '',
        confirmLabel: 'Delete',
        destructive: true,
        onConfirm: async () => {
          await editChat(agent.name, connection, deleting.id, 'DELETE') // a failure shows in the dialog
          await refetch()
        }
      }),
      automated > 0 &&
        jsx('div', {
          className: 'bl-foot',
          children: jsx('button', { type: 'button', className: 'bl-all', 'aria-pressed': runs, onClick: () => setRuns(!runs), children: runs ? 'Hide automated runs' : `Show automated runs (${automated})` })
        })
    ]
  })
}

function Roster({ storage }) {
  const [q, setQ] = useState('')
  const [history, setHistory] = useState(null)
  const connection = useValue(host.state.connectionId)
  const current = keyOf(useValue(host.state.profile))
  const focused = useValue(host.state.focusedStoredSessionId)
  const open = useValue(host.state.gateway) === 'open'
  const busy = useValue($busy)
  const seen = useValue($seen)
  const customize = useValue($customize)
  const cacheKey = `main:${connection ?? ''}`
  const full = useQuery({
    queryKey: ['bot-list', 'main', connection],
    queryFn: async () => {
      const { profiles } = await host.request('profiles.list', {})
      const slim = await Promise.all(profiles.map(async p => {
        const chat = await mainChat(p, connection)
        return { name: p.name, display_name: p.display_name, is_default: p.is_default, latest: p.last_session?.id, chat: chat && { ...chat, preview: (chat.preview ?? '').slice(0, 160) } }
      }))
      storage.set(cacheKey, slim)
      return slim
    },
    enabled: open, // asked before the socket is up, the call only fails and backs off
    refetchInterval: POLL_MS
  })
  // First paint: the list as it last was, else names without messages, while the full read runs.
  const cached = useMemo(() => storage.get(cacheKey, null), [cacheKey])
  const names = useQuery({
    queryKey: ['bot-list', 'names', connection],
    queryFn: async () => (await host.request('profiles.list', { include_sessions: false })).profiles,
    enabled: open && !cached && !full.data
  })
  const data = full.data ?? cached ?? names.data
  const loaded = !!(full.data ?? cached)
  const { isError, isPending } = full
  const layouts = useValue($layout)
  const layout = { ...NO_LAYOUT, ...layouts[connection ?? ''] }
  const [showHidden, setShowHidden] = useState(false)
  const agents = useMemo(
    () => [...(data ?? [])].sort((a, b) => (b.chat?.last_active ?? 0) - (a.chat?.last_active ?? 0) || a.name.localeCompare(b.name)),
    [data]
  )

  const seenKey = name => `${connection ?? ''}/${name}`
  // Unread = newer than the last time you had that chat open. Agents met for the first time start read.
  useEffect(() => {
    if (!full.data) return
    const next = { ...(seen ?? {}) }
    let changed = false
    for (const a of agents) {
      const at = a.chat?.last_active ?? 0
      const k = seenKey(a.name)
      const looking = a.name === current && a.chat?.id === focused
      if (next[k] === undefined || (looking && next[k] < at)) {
        next[k] = at
        changed = true
      }
    }
    if (changed) {
      $seen.set(next)
      storage.set('seen', next)
    }
  }, [agents, current, focused, connection, seen])

  // Once you click or type, where you are is your choice: the jump below must not pull you out of it.
  useEffect(() => {
    const stay = () => $landed.set(true)
    const events = ['pointerdown', 'keydown']
    events.forEach(e => window.addEventListener(e, stay, true))
    return () => events.forEach(e => window.removeEventListener(e, stay, true))
  }, [])

  // A fresh window that lands on nothing, or on an agent's latest scheduled run, goes to the main chat.
  useEffect(() => {
    if ($landed.get() || !full.data) return
    $landed.set(true)
    if (!focused) {
      const agent = full.data.find(a => a.name === current)
      if (agent?.chat && /^#?\/?$/.test(location.hash)) openMain(agent)
      return
    }
    const agent = full.data.find(a => a.latest === focused && a.chat && a.chat.id !== focused)
    if (!agent) return
    persistedChats(agent.name, connection, 60).then(({ sources }) => {
      if (AUTOMATED.has(sources.get(focused)) && host.state.focusedStoredSessionId.get() === focused) openMain(agent)
    }, () => {})
  }, [full.data])

  const Panel = customize && customizePanel()
  if (Panel) return jsx(Panel, { agent: customize, onBack: () => $customize.set(null) })
  if (history) return jsx(History, { agent: history, onBack: () => setHistory(null) })

  const needle = q.trim().toLowerCase()
  const found = agents.filter(a => !needle || `${a.name} ${a.display_name}`.toLowerCase().includes(needle))
  const isHidden = a => layout.hidden.includes(a.name)
  const isPinned = a => layout.pinned.includes(a.name)
  // Pinned first, then the dragged order. An agent the order has never seen goes on top, newest first.
  const arranged = list => list.map((a, i) => [layout.order.indexOf(a.name), i, a]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2])
  const inPlace = list => [...arranged(list.filter(isPinned)), ...arranged(list.filter(a => !isPinned(a)))]
  const listed = inPlace(found.filter(a => !isHidden(a)))
  const tucked = found.filter(isHidden)
  const shown = showHidden || needle ? [...listed, ...tucked] : listed

  const save = patch => {
    const next = { ...$layout.get(), [connection ?? '']: { ...layout, ...patch } }
    $layout.set(next)
    storage.set('layout', next)
  }
  const toggled = (list, name, on) => (on ? [...new Set([...list, name])] : list.filter(x => x !== name))
  const everyone = () => inPlace(agents).map(a => a.name)
  const arrange = {
    pin: (name, on) => save({ pinned: toggled(layout.pinned, name, on) }),
    hide: (name, on) => save({ hidden: toggled(layout.hidden, name, on) }),
    mark: (agent, unread) => {
      const at = agent.chat.last_active ?? 0
      const next = { ...$seen.get(), [seenKey(agent.name)]: unread ? at - 1 : at }
      $seen.set(next)
      storage.set('seen', next)
    },
    /** Dropping beside a pinned agent pins; dropping below the pinned ones unpins. */
    drop: (name, target, side) => {
      const order = everyone().filter(x => x !== name)
      order.splice(order.indexOf(target) + (side === 'after' ? 1 : 0), 0, name)
      save({ order, pinned: toggled(layout.pinned, name, layout.pinned.includes(target)) })
    },
    move: (name, by) => {
      const group = listed.filter(a => isPinned(a) === layout.pinned.includes(name)).map(a => a.name)
      const target = group[group.indexOf(name) + by]
      if (target) arrange.drop(name, target, by < 0 ? 'before' : 'after')
    }
  }
  return jsxs('div', {
    className: 'bl-root',
    children: [
      jsxs('div', { className: 'bl-head', children: [jsx('h2', { children: 'Agents' }), layout.order.length > 0 && icon('clock', 'Sort by latest message again', () => save({ order: [] })), icon('edit', 'New chat', () => report(host.newChat(current)))] }),
      jsx('input', { className: 'bl-search', type: 'search', placeholder: 'Search', 'aria-label': 'Search agents', value: q, onChange: e => setQ(e.target.value) }),
      jsxs('div', {
        className: 'bl-list',
        children: [
          ...shown.map(a =>
            jsx(Row, {
              agent: a,
              active: a.name === current,
              arrange,
              hidden: isHidden(a),
              pinned: isPinned(a),
              busy: !!busy[a.name],
              loaded,
              unread: !busy[a.name] && (a.chat?.last_active ?? 0) > (seen?.[seenKey(a.name)] ?? Infinity),
              onHistory: setHistory
            }, a.name)
          ),
          tucked.length > 0 && !needle && jsx('button', { type: 'button', className: 'bl-toggle', 'aria-expanded': showHidden, onClick: () => setShowHidden(!showHidden), children: showHidden ? 'Tuck hidden agents away' : `Hidden agents (${tucked.length})` }),
          !shown.length && !tucked.length && jsx('div', { className: 'bl-note', children: isPending ? 'Loading…' : isError ? 'Could not load your agents. Use All chats below.' : 'No agents found.' })
        ]
      }),
      jsxs('div', {
        className: 'bl-foot',
        children: [
          jsxs('button', { type: 'button', className: 'bl-all', onClick: () => setEnabled(storage, false), children: [jsx(Codicon, { name: 'list-tree', size: '1rem' }), 'All chats'] }),
          customizePanel() && jsxs('button', { type: 'button', className: 'bl-all', onClick: () => $customize.set(current), children: [jsx(Codicon, { name: 'symbol-color', size: '1rem' }), 'Customize'] })
        ]
      })
    ]
  })
}

function setEnabled(storage, on) {
  $enabled.set(on)
  storage.set('enabled', on)
}

/** Follows the sidebar as Hermes mounts and unmounts it, and draws into it. */
function Mount({ storage }) {
  const enabled = useValue($enabled)
  const [slot, setSlot] = useState(null)
  const slotRef = useRef(null)

  useEffect(() => {
    const style = document.createElement('style')
    style.textContent = css
    document.head.appendChild(style)
    const sync = () => {
      const bar = document.querySelector(SIDEBAR)
      const prev = slotRef.current
      if (prev && prev.parentElement === bar) return
      prev?.remove()
      if (!bar) {
        if (prev) setSlot((slotRef.current = null))
        return
      }
      const el = document.createElement('div')
      el.className = 'bl-root'
      bar.appendChild(el)
      setSlot((slotRef.current = el))
    }
    let queued = 0
    const observer = new MutationObserver(() => {
      queued ||= requestAnimationFrame(() => {
        queued = 0
        sync()
      })
    })
    observer.observe(document.body, { childList: true, subtree: true })
    sync()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(queued)
      slotRef.current?.parentElement?.removeAttribute(ON)
      slotRef.current?.remove()
      style.remove()
    }
  }, [])

  // Once, ever: fold the far-left menu to icons so the agent list leads. After that it is the user's.
  useEffect(() => {
    if (!slot || storage.get('railFolded', false)) return
    const fold = document.querySelector('button[aria-label="Collapse sidebar"]')
    if (!fold) return
    storage.set('railFolded', true)
    fold.click()
  }, [slot])

  useEffect(() => {
    if (!slot) return
    slot.parentElement?.toggleAttribute(ON, enabled)
    slot.style.height = enabled ? '' : 'auto'
    slot.style.flex = enabled ? '' : 'none'
  }, [slot, enabled])

  if (!slot) return null
  return portal(
    enabled
      ? jsx(Roster, { storage })
      : jsxs('button', { type: 'button', className: 'bl-all bl-back', onClick: () => setEnabled(storage, true), children: [jsx(Codicon, { name: 'arrow-left', size: '1rem' }), 'Back to agent list'] }),
    slot
  )
}

export function registerSidebar(ctx) {
  $enabled.set(ctx.storage.get('enabled', true))
  $seen.set(ctx.storage.get('seen', null))
  $layout.set(ctx.storage.get('layout', {}))

  const owners = new Map()
  ctx.onEvent('*', event => {
    const start = event.type === 'message.start'
    if (event.replayed || !(start || event.type === 'message.complete' || event.type === 'turn.error')) return
    const sid = event.session_id
    const owner = event.profile || (sid && sid === host.state.focusedSessionId.get() ? host.state.profile.get() : owners.get(sid))
    if (!owner) return
    if (sid) owners.set(sid, owner)
    $busy.set({ ...$busy.get(), [keyOf(owner)]: start })
  })

  ctx.registerMany([
    { id: 'mount', area: TITLEBAR_AREAS.right, render: () => jsx(Mount, { storage: ctx.storage }) },
    { id: 'toggle', area: PALETTE_AREA, data: { id: 'bot-list.toggle', keywords: ['bots', 'agents', 'sidebar', 'chats'], label: 'Switch between agent list and all chats', run: () => setEnabled(ctx.storage, !$enabled.get()) } },
    { id: 'customize', area: PALETTE_AREA, data: { id: 'bot-list.customize', keywords: ['avatar', 'face', 'color', 'character'], label: 'Customize agent avatars', run: () => { setEnabled(ctx.storage, true); $customize.set(keyOf(host.state.profile.get())) } } }
  ])
}
