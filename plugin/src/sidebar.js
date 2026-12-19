/**
 * Puts the agent list inside the stock Chats sidebar and hides the stock list with CSS while it shows, so
 * width, collapse, shortcuts and the phone sheet stay Hermes' own. If an update renames that sidebar,
 * nothing is hidden and the stock list simply shows again. Only the full edition does this.
 */
import { AgentOrb, atom, Codicon, host, PALETTE_AREA, TITLEBAR_AREAS, useValue } from '@hermes/plugin-sdk'
import { useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

import { $customize, keyOf, registerRoster, Roster, rosterCss } from './roster.js'

const SIDEBAR = '[data-tour="sessions-sidebar"]'
const ON = 'data-bot-list'
const css = `
[${ON}]{position:relative}
[${ON}]>:not(.bl-root){display:none!important}
.bl-head{-webkit-app-region:drag}
.bl-head>*:not(h2){-webkit-app-region:no-drag}
`

const $enabled = atom(true)

/** `react-dom` is not offered to runtime plugins; this is the element `createPortal` returns. */
const portal = (children, el) => ({ $$typeof: Symbol.for('react.portal'), key: null, children, containerInfo: el, implementation: null })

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
    style.textContent = css + rosterCss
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

/** avatars.js draws the live face over this. */
export const Face = ({ name, size }) => jsx(AgentOrb, { profile: name, connectionId: useValue(host.state.connectionId), size })

export function registerSidebar(ctx, onWear) {
  $enabled.set(ctx.storage.get('enabled', true))
  registerRoster(ctx, { Face, onWear, editChat, onAllChats: () => setEnabled(ctx.storage, false), land: true })

  ctx.registerMany([
    { id: 'mount', area: TITLEBAR_AREAS.right, render: () => jsx(Mount, { storage: ctx.storage }) },
    { id: 'toggle', area: PALETTE_AREA, data: { id: 'bot-list.toggle', keywords: ['bots', 'agents', 'sidebar', 'chats'], label: 'Switch between agent list and all chats', run: () => setEnabled(ctx.storage, !$enabled.get()) } },
    { id: 'customize', area: PALETTE_AREA, data: { id: 'bot-list.customize', keywords: ['avatar', 'face', 'color', 'character'], label: 'Customize agent avatars', run: () => { setEnabled(ctx.storage, true); $customize.set(keyOf(host.state.profile.get())) } } }
  ])
}
