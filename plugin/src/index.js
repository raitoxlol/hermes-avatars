// The full edition: live faces everywhere in Hermes, and the agent list in place of the chat list.
import { registerAvatars, wear } from './avatars.js'
import { Customize } from './customize.js'
import { registerMini } from './mini.js'
import { setRest } from './picture.js'
import { Face, registerSidebar } from './sidebar.js'
import { live, norm, onState, setState } from './states.js'
import { jsx } from 'react/jsx-runtime'

export default {
  id: 'hermes-avatars',
  name: 'Hermes Avatar Engine',
  description: 'Live animated faces for your agents, a messenger-style agent list, and a panel to pick each look.',
  defaultEnabled: true,
  register(ctx) {
    setRest(ctx.rest?.bind(ctx) ?? null)
    ctx.onDispose(() => setRest(null))
    registerAvatars(ctx)
    registerSidebar(ctx, wear)
    registerMini(ctx, {
      panel: props => jsx(Customize, { ...props, onWear: wear, Face }),
      states: { norm, get: id => live.get(id)?.state ?? 'idle', set: setState, subscribe: onState }
    })
  }
}
