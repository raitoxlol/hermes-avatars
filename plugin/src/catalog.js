// The edition for the Hermes plugin catalog: the agent list in a pane of its own, with live faces in it.
// It only uses the plugin SDK and never touches Hermes' own markup.
import { AgentOrb, atom, host, PALETTE_AREA, setPortalAgentAvatar, useValue } from '@hermes/plugin-sdk'
import { useEffect, useRef } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

import { mountAvatar } from '../../vendor/open-bot-avatar/src/dom/index.ts'
import { customizeCss, materialOf } from './customize.js'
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
    const avatar = mountAvatar(ref.current, {
      definition: look.definition,
      color: look.color,
      eyeColor: look.eyeColor,
      material: materialOf(look.material),
      ...(live.get(agentId) ?? { state: 'idle', mood: 'neutral' }),
      label: '',
      reducedMotion: 'system'
    })
    const off = onState((id, now) => id === agentId && avatar.update(now))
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

const Pane = ({ storage }) => jsxs('div', { style: { height: '100%', minHeight: 0 }, children: [jsx('style', { children: rosterCss + customizeCss }), jsx(Roster, { storage })] })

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
      { id: 'agents', area: 'panes', title: 'Agents', data: { placement: 'left', width: '300px' }, render: () => jsx(Pane, { storage: ctx.storage }) },
      { id: 'customize', area: PALETTE_AREA, data: { id: 'hermes-avatars.customize', keywords: ['avatar', 'face', 'color', 'character'], label: 'Customize agent avatars', run: () => $customize.set(keyOf(host.state.profile.get())) } }
    ])
    ctx.onDispose(() => {
      unBusy?.()
      unGateway()
      unConnection()
      stopTimers()
    })
  }
}
