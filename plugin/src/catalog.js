// The edition for the Hermes plugin catalog: the agent list in a pane of its own, with live faces in it.
// It only uses the plugin SDK and never touches Hermes' own markup.
import { AgentOrb, atom, host, PALETTE_AREA, ROUTES_AREA, setPortalAgentAvatar, SIDEBAR_NAV_AREA, useValue } from '@hermes/plugin-sdk'
import { useEffect, useRef } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

import { mountAvatar } from '../../vendor/open-bot-avatar/src/dom/index.ts'
import { Customize, customizeCss, materialOf } from './customize.js'
import { readLook } from './look.js'
import { $customize, keyOf, registerRoster, Roster, rosterCss } from './roster.js'
import { followBusy, live, norm, onState, readEvent, setState, stopTimers } from './states.js'

/** Live canvases at once; agents past this keep their picture. */
const MAX_LIVE = matchMedia('(pointer: coarse)').matches ? 8 : 40
let liveNow = 0

/** agent → the look stored in its picture, or null */
const $looks = atom({})

const wear = (name, image) => $looks.set({ ...$looks.get(), [name]: readLook(image) })

async function readPictures() {
  const connection = host.state.connectionId.get()
  const { profiles } = await host.request('profiles.list', { include_sessions: false })
  const looks = {}
  for (const { name, has_avatar } of profiles) {
    if (!has_avatar) continue
    const asset = await host.request('profiles.get_asset', { name, asset: 'avatar' })
    if (host.state.connectionId.get() !== connection) return
    if (!asset?.found) continue
    looks[name] = readLook(asset.data)
    if (looks[name]) setPortalAgentAvatar(name, { image: asset.data }, connection) // Hermes keeps the first picture it saw
  }
  $looks.set(looks)
}

function LiveFace({ name, look, size }) {
  const ref = useRef(null)
  useEffect(() => {
    if (liveNow >= MAX_LIVE) return
    liveNow += 1
    const agentId = norm(name)
    const now = live.get(agentId) ?? { state: 'idle', mood: 'neutral' }
    const avatar = mountAvatar(ref.current, {
      definition: look.definition,
      color: look.color,
      eyeColor: look.eyeColor,
      material: materialOf(look, now.state),
      ...now,
      label: '',
      reducedMotion: 'system'
    })
    const off = onState((id, now) => id === agentId && avatar.update({ ...now, material: materialOf(look, now.state) }))
    return () => {
      off()
      avatar.destroy()
      liveNow -= 1
    }
  }, [name, look])
  return jsx('span', { ref, style: { position: 'relative', display: 'block', width: size, height: size } })
}

function Face({ name, size }) {
  const look = useValue($looks)[name]
  const connectionId = useValue(host.state.connectionId)
  return look ? jsx(LiveFace, { name, look, size }) : jsx(AgentOrb, { profile: name, connectionId, size })
}

const PATH = '/hermes-avatars'
/** The pane folds away in small windows; the page does not. */
const show = () => (host.state.viewport.get().width < 1024 || !host.revealPane ? host.navigate(PATH) : host.revealPane('hermes-avatars:agents'))

const Pane = ({ storage }) => jsxs('div', { style: { height: '100%', minHeight: 0 }, children: [jsx('style', { children: rosterCss + customizeCss }), jsx(Roster, { storage })] })

/** The rail's page. Small windows fold the pane away, so there it is the agent list; else it is Customize. */
function Page({ storage }) {
  const small = useValue(host.state.viewport).width < 1024
  const agent = keyOf(useValue(host.state.profile))
  return jsxs('div', {
    className: 'h-full',
    style: { width: '100%', maxWidth: small ? undefined : 460, margin: '0 auto' },
    children: small
      ? jsx(Pane, { storage })
      : [jsx('style', { children: rosterCss + customizeCss }, 'css'), jsx(Customize, { agent, onBack: () => host.navigate('/'), onWear: wear, Face, backdrop: true }, 'panel')]
  })
}

export default {
  id: 'hermes-avatars',
  name: 'Hermes Avatars',
  description: 'A live animated face for every agent, in a messenger-style list, and a panel to pick each look.',
  defaultEnabled: true,
  register(ctx) {
    registerRoster(ctx, { Face, onWear: wear, backdrop: true })

    ctx.onEvent('*', event => {
      const now = readEvent(event)
      if (now) setState(now.agentId, now.state, now.mood, event.type)
    })
    const unBusy = followBusy()

    let readFor = null
    const refresh = () => {
      const connection = host.state.connectionId.get()
      if (host.state.gateway.get() !== 'open' || readFor === connection) return
      readFor = connection
      readPictures().catch(error => {
        readFor = null
        console.warn('[hermes-avatars] could not read the agents\u2019 pictures:', error)
      })
    }
    const unGateway = host.state.gateway.subscribe(refresh)
    const unConnection = host.state.connectionId.subscribe(refresh)

    ctx.registerMany([
      { id: 'agents', area: 'panes', title: 'Agents', data: { placement: 'left', dock: { pane: 'workspace', pos: 'left' }, width: '300px', minWidth: '240px', collapsible: true }, render: () => jsx(Pane, { storage: ctx.storage }) },
      { id: 'customize', area: PALETTE_AREA, data: { id: 'hermes-avatars.customize', keywords: ['avatar', 'face', 'color', 'character'], label: 'Customize agent avatars', run: () => { $customize.set(keyOf(host.state.profile.get())); show() } } },
      { id: 'show', area: PALETTE_AREA, data: { id: 'hermes-avatars.show', keywords: ['agents', 'avatars', 'faces', 'list'], label: 'Show the agent list', run: show } },
      { id: 'page', area: ROUTES_AREA, data: { path: PATH }, render: () => jsx(Page, { storage: ctx.storage }) },
      { id: 'nav', area: SIDEBAR_NAV_AREA, data: { path: PATH, label: 'Avatars', codicon: 'smiley' } }
    ])
    ctx.onDispose(() => {
      unBusy?.()
      unGateway()
      unConnection()
      stopTimers()
    })
  }
}
