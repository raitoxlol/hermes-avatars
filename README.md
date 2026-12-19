# Hermes Avatar Engine

Live animated faces for your [Hermes](https://github.com/NousResearch/hermes-agent) agents, in a sidebar that works like a messenger.

[![Preview](docs/preview.webp)](docs/demo.mp4)

[Watch the full demo](docs/demo.mp4) (42 seconds)

- **Faces that react.** An agent's avatar thinks, works, waits for you and celebrates along with the real chat.
- **43 characters**, any color, three finishes: Smooth, Fluffy and Glass.
- **Any emoji.** Type or paste one and it becomes a live avatar that turns, blinks and celebrates, or a Smooth, Fluffy or Glass version of
  its shape. Eight genres to browse. Faces change expression while the agent works.
- **One row per agent**, showing its last message. Pin, drag, hide, or right-click for more. Older chats are behind the clock button.
- **Your look follows the agent.** It is saved inside the agent's own picture, so every device with the plugin shows it.

## Install

In Hermes: **Hermes Market → Plugins → + (Install from Git)**, then enter

```
raitoxlol/hermes-avatars
```

Then click **Customize** at the bottom of the agent list and pick a face.

Hermes marks it "Unverified", as it does any plugin outside its own catalog. [`desktop/plugin.js`](desktop/plugin.js) is the whole plugin,
not minified, if you want to read it first.

Tested with Hermes 1.0.7, mostly in the browser version and more lightly in the macOS app. The plugin draws over parts of the Hermes window, so a
future Hermes update may need an update here too. If that happens, the normal chat list and pictures show again.

<details>
<summary>Install by hand</summary>

```sh
git clone https://github.com/raitoxlol/hermes-avatars
mkdir -p ~/.hermes/desktop-plugins/hermes-avatars
cp hermes-avatars/desktop/plugin.js ~/.hermes/desktop-plugins/hermes-avatars/
```

Run this on the computer the app runs on. For the browser version, that is the Hermes server.

**Saving from Safari (optional).** Safari cannot write WebP, so Customize would save a still picture from an iPhone. To keep the picture
moving, add the small backend in [`backend/`](backend/) on the Hermes server (it uses Pillow, which Hermes ships with):

```sh
mkdir -p ~/.hermes/plugins/hermes-avatars
cp -r hermes-avatars/backend/* ~/.hermes/plugins/hermes-avatars/
```

Then add `hermes-avatars` to `plugins.enabled` in `~/.hermes/config.yaml` and restart the Hermes web server. Without it everything still works;
only saves from Safari stay still.
</details>

There is also a smaller edition in [`catalog/`](catalog/) that uses only the official plugin SDK: the agent list gets its own pane beside
Chats, and the faces are live there. Use one or the other, not both.

## On your phone

- **In the phone's browser**, open the same Hermes address you use elsewhere and sign in. The list, the live faces and Customize all work there.
  Add it to your home screen to open it like an app.
- **The Avatars app** is a full screen of your agents' live faces. Add `?avatars` to that address (for example
  `https://your-hermes-address/?avatars`), then use Share, Add to Home Screen. Faces also react to chats started on another device.
  Tap a face to customize it, or the bubble to chat. `?avatars=<agent>` opens one agent's Customize. On a computer, it is the smiley in the side rail.
- **In the Hermes Mobile app**, plugins do not run, so faces do not react and there is no Customize. It can only use the picture Customize
  saved: a short moving loop in the finish you picked, or a still when you saved from Safari.

## Use

![Agent list with its right-click menu](docs/agents.jpg)

- **Right-click** an agent (long-press on touch) for past chats, pin, hide, mark as read and more.
- **Drag** to reorder. **Cmd/Ctrl-click** opens in a new tab.
- **All chats** at the bottom brings the normal Hermes list back.
- To remove everything, turn the plugin off or uninstall it under Plugins. Pictures you saved stay with your agents.

![Customize panel](docs/customize.jpg)

## Make your own character

From a clone of this repo, with Node 23.6 or newer, `rsvg-convert` and `ffmpeg`, on the machine Hermes runs on:

```sh
node bin/hermes-avatar.mjs generate --persona "Cal, a desk calendar" --color "#f2384b" --set-agent cal
```

It asks Hermes' own model to draw the character, then the Claude CLI if that fails. `--engine offline` uses no model and picks a ready-made
shape. The agent's old picture is backed up to `~/.hermes/avatar-engine/backups/`.

To offer a character in Customize, add it to `gallery/`, then run `npm install` and `npm run build`.

## Privacy

The plugin makes no network requests of its own. It only talks to your Hermes. Nothing is collected.

## Credits

The characters are drawn by [Open Bot Avatar](https://github.com/DominikScholz/open-bot-avatar) by Dominik Scholz (MIT). 23 of the
characters come from that project, and its source is included in `vendor/` with its license.

This is an independent project, not affiliated with Nous Research. MIT license.
