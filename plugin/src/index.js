// The full edition: live faces everywhere in Hermes, and the agent list in place of the chat list.
import { registerAvatars, wear } from './avatars.js'
import { registerSidebar } from './sidebar.js'

export default {
  id: 'hermes-avatars',
  name: 'Hermes Avatar Engine',
  description: 'Live animated faces for your agents, a messenger-style agent list, and a panel to pick each look.',
  defaultEnabled: true,
  register(ctx) {
    registerAvatars(ctx)
    registerSidebar(ctx, wear)
  }
}
