# Hermes Avatars

A live animated face for every agent, in a messenger-style list inside Hermes Desktop.

- **Faces that react.** In the Agents pane, each face thinks, works, waits and celebrates along with the real chat.
- **43 characters**, any color, three finishes: Smooth, Fluffy and Glass. Pick one under **Customize** or **Avatars** in the rail.
- **Any emoji.** Type or paste one and it becomes a live avatar that turns, blinks and celebrates, or a Smooth, Fluffy or Glass version of
  its shape. Eight genres to browse. Faces change expression while the agent works.
- **One row per agent**, with its last message. Pin, drag, hide, or right-click for more. Past chats are behind the clock button.
- In small windows and on phones, open the list from **Avatars** in the rail.

## What it reads and writes

- Reads your agents, their last message and their list of past chats, to draw the rows. Nothing leaves Hermes: no network requests of
  its own, no telemetry.
- Writes an agent's profile picture only when you press **Save** in Customize. **Undo** puts the previous one back until you leave the
  panel. The look is stored inside the picture file itself.
- Keeps pins, order, hidden agents and read marks in the plugin's own storage.

It has no agent tools, hooks, background processes or credentials, and uses only the Desktop plugin SDK.

## Source

`desktop/plugin.js` is a readable, unminified bundle. It is built from [`plugin/src`](https://github.com/raitoxlol/hermes-avatars/tree/main/plugin/src)
with `npm ci && npm run build`. The characters are drawn by [Open Bot Avatar](https://github.com/DominikScholz/open-bot-avatar) by Dominik Scholz (MIT).

The repository also has a fuller edition that replaces the Chats sidebar and animates faces across the whole app. It goes beyond the SDK,
so it is not part of this listing. Use one or the other, not both.

MIT license.
