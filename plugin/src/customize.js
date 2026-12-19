/**
 * The Customize panel: pick an agent, a character, a colour and a finish, see it live, save.
 * roster.js shows it and provides the `bl-` header styles it uses.
 */
import { Codicon, defaultAgentDisplayName, host, SegmentedControl, setPortalAgentAvatar, Switch, useQuery, useValue } from '@hermes/plugin-sdk'
import { useEffect, useMemo, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

import { mountAvatar } from '../../vendor/open-bot-avatar/src/dom/index.ts'
import { fluffy } from '../../vendor/open-bot-avatar/src/dom/materials/fluffy.ts'
import { glass } from '../../vendor/open-bot-avatar/src/dom/materials/glass.ts'
import { renderAvatarSvg } from '../../vendor/open-bot-avatar/src/index.ts'
import { PACKS } from './emoji-packs.js'
import { emojiIn, emojiMaterial, emojiPicture, traceEmoji } from './emoji.js'
import gallery from './gallery.json'
import { eyeColorFor, readLook, writeLook } from './look.js'

const FINISHES = { fluffy, glass }
/** @param {object} look @param {string} [state] what the agent is doing: emoji faces change expression with it */
export const materialOf = (look, state) => (look.material === 'emoji' ? emojiMaterial(look.emoji, state) : FINISHES[look.material] ?? 'flat')

const SWATCHES = ['#f2384b', '#ff6a1a', '#f8a01c', '#1fbf68', '#14b3a5', '#1f7cf2', '#8b5cf6', '#ec4899', '#a8693f', '#7a7a7a', '#f4f4f4']
const PICTURE_PX = 256

export const customizeCss = `
.hac-agents{display:flex;flex-wrap:wrap;gap:2px;padding:2px 10px 8px;flex:none}
.hac-agent{flex:none;width:44px;height:44px;padding:6px;border:0;border-radius:12px;background:none;cursor:pointer}
.hac-agent>span{display:block;position:relative;width:32px;height:32px}
.hac-agent:hover{background:color-mix(in srgb,currentColor 6%,transparent)}
.hac-agent[aria-pressed=true]{background:color-mix(in srgb,currentColor 14%,transparent)}
.hac-scroll{flex:1;min-height:0;overflow-y:auto;padding:0 14px 14px;scrollbar-width:thin}
.hac-top{flex:none;padding:0 14px}
.hac-stage{position:relative;width:min(140px,19vh);height:min(140px,19vh);margin:0 auto 2px}
.hac-who{margin:0 0 10px;text-align:center;font-size:13px;color:var(--ui-text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hac-who b{color:var(--ui-text-primary);font-weight:600}
.hac-label{margin:16px 0 8px;font-size:12px;font-weight:600;color:var(--ui-text-secondary)}
.hac-colors{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;justify-items:center}
.hac-color{position:relative;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:var(--c);box-shadow:inset 0 0 0 1px color-mix(in srgb,currentColor 18%,transparent);cursor:pointer;overflow:hidden}
.hac-color[aria-pressed=true],.hac-color[data-on]{outline:2px solid var(--ui-text-primary);outline-offset:2px}
.hac-color input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.hac-any{background:conic-gradient(#f2384b,#f8a01c,#1fbf68,#14b3a5,#1f7cf2,#8b5cf6,#ec4899,#f2384b)}
.hac-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(54px,1fr));gap:6px}
.hac-pick{aspect-ratio:1;min-width:0;padding:2px;border:0;border-radius:12px;background:color-mix(in srgb,currentColor 5%,transparent);cursor:pointer}
.hac-pick:hover{background:color-mix(in srgb,currentColor 11%,transparent)}
.hac-pick[aria-pressed=true]{background:color-mix(in srgb,currentColor 14%,transparent);box-shadow:inset 0 0 0 2px var(--ui-text-primary)}
.hac-pick img{display:block;width:100%;height:100%}
.hac-eyes{display:flex;align-items:center;gap:8px;width:max-content;margin:14px 0 0;font-size:13px;cursor:pointer}
.hac-emoji{box-sizing:border-box;width:100%;height:36px;padding:0 12px;border:0;border-radius:10px;background:color-mix(in srgb,currentColor 7%,transparent);color:inherit;font:inherit;font-size:16px}
.hac-emoji::placeholder{color:var(--ui-text-secondary);font-size:13.5px}
.hac-missing{margin:6px 0 0;font-size:12px;color:var(--ui-text-secondary)}
.hac-genres{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}
.hac-genre{height:28px;padding:0 11px;border:0;border-radius:14px;background:color-mix(in srgb,currentColor 7%,transparent);color:inherit;font:inherit;font-size:12.5px;cursor:pointer}
.hac-genre:hover{background:color-mix(in srgb,currentColor 13%,transparent)}
.hac-genre[aria-pressed=true]{background:var(--ui-text-primary);color:var(--ui-chat-surface-background,var(--background))}
.hac-glyph{font:30px/1 "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",emoji}
.hac-foot{display:flex;align-items:center;gap:8px;padding:10px 14px 12px;flex:none;border-top:1px solid color-mix(in srgb,currentColor 10%,transparent)}
.hac-save{flex:1;height:36px;border:0;border-radius:10px;background:var(--ui-text-primary);color:var(--ui-chat-surface-background,var(--background));font:inherit;font-size:13.5px;font-weight:600;cursor:pointer}
.hac-save:disabled{opacity:.35;cursor:default}
.hac-undo{height:36px;padding:0 12px;border:0;border-radius:10px;background:color-mix(in srgb,currentColor 8%,transparent);color:inherit;font:inherit;font-size:13.5px;cursor:pointer}
:is(.hac-agent,.hac-color,.hac-pick,.hac-save,.hac-undo,.hac-genre,.hac-emoji):focus-visible{outline:2px solid #3b9dff;outline-offset:2px}
`

const svgUrl = (definition, color, size) =>
  `data:image/svg+xml,${encodeURIComponent(renderAvatarSvg(definition, { color, eyeColor: eyeColorFor(color), size, state: 'idle', mood: 'neutral' }))}`

const sameLook = (a, b) => !!a && !!b && a.definition.body.path === b.definition.body.path && a.color === b.color && a.material === b.material && a.emoji?.char === b.emoji?.char && a.emoji?.eyes === b.emoji?.eyes

/** The still picture for places that cannot draw live. It shows the flat finish, on a soft disc if asked. */
async function pictureOf(look, backdrop) {
  let img
  if (look.material === 'emoji') img = emojiPicture(look, PICTURE_PX)
  else {
    img = new Image()
    img.src = svgUrl(look.definition, look.color, PICTURE_PX)
    await img.decode()
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = PICTURE_PX
  const pen = canvas.getContext('2d')
  if (backdrop) {
    pen.fillStyle = `color-mix(in srgb, ${look.color} 22%, ${eyeColorFor(look.color) === '#151515' ? '#14141c' : '#ffffff'})`
    pen.fillRect(0, 0, PICTURE_PX, PICTURE_PX)
  }
  const inset = backdrop ? PICTURE_PX * 0.08 : 0 // the disc crops the corners
  pen.drawImage(img, inset, inset, PICTURE_PX - 2 * inset, PICTURE_PX - 2 * inset)
  return writeLook(canvas.toDataURL('image/webp', 0.9), look) // Safari answers with PNG, which is fine too
}

const pictureNow = async name => {
  const asset = await host.request('profiles.get_asset', { name, asset: 'avatar' })
  return asset?.found ? asset.data : null
}

async function store(name, image, onWear) {
  await host.request('profiles.set_asset', image ? { name, asset: 'avatar', data: image } : { name, asset: 'avatar', clear: true })
  onWear(name, image)
  setPortalAgentAvatar(name, { image }, host.state.connectionId.get())
}

function Stage({ look }) {
  const ref = useRef(null)
  const avatar = useRef(null)
  const options = { definition: look.definition, color: look.color, eyeColor: eyeColorFor(look.color), material: materialOf(look) }
  useEffect(() => {
    avatar.current = mountAvatar(ref.current, { ...options, state: 'idle', mood: 'happy', followPointer: true, label: '', reducedMotion: 'system' })
    return () => avatar.current.destroy()
  }, [])
  useEffect(() => avatar.current.update(options), [look])
  return jsx('div', { className: 'hac-stage', ref })
}

function Grid({ title, items, look, onPick }) {
  if (!items.length) return null
  return jsxs('section', {
    children: [
      jsx('h3', { className: 'hac-label', children: title }),
      jsx('div', {
        className: 'hac-grid',
        children: items.map(({ definition, color, url }) =>
          jsx('button', {
            type: 'button',
            className: 'hac-pick',
            title: definition.name,
            'aria-label': definition.name,
            'aria-pressed': look?.definition.body.path === definition.body.path,
            onClick: () => onPick({ definition, color }),
            children: jsx('img', { src: url, alt: '', loading: 'lazy' })
          }, definition.id)
        )
      })
    ]
  })
}

const CHARACTERS = 'Characters'

/** The genre chips, the box that turns any emoji into an avatar, and the chosen genre's emoji. */
function Genres({ look, genre, setGenre, onPick }) {
  const [missing, setMissing] = useState(null)
  const wear = char => {
    const made = traceEmoji(char)
    setMissing(made ? null : char)
    // A new emoji shows as itself; staying on fluffy or glass keeps that finish.
    if (made) onPick({ ...made, material: look.emoji ? look.material : 'emoji' })
  }
  const pack = PACKS.find(p => p.genre === genre)
  return jsxs('section', {
    children: [
      jsx('h3', { className: 'hac-label', children: 'Turn an emoji into an avatar' }),
      jsx('input', {
        className: 'hac-emoji',
        value: '',
        placeholder: 'Type or paste any emoji',
        'aria-label': 'Type or paste any emoji',
        autoComplete: 'off',
        spellCheck: false,
        onChange: e => {
          const char = emojiIn(e.target.value)
          if (char) wear(char)
          else if (e.target.value.trim()) setMissing(e.target.value.trim().slice(0, 12))
        }
      }),
      missing && jsx('p', { className: 'hac-missing', role: 'status', children: emojiIn(missing) ? `This device can\u2019t draw ${missing}. Try another one.` : `\u201c${missing}\u201d is not an emoji.` }),
      jsx('div', {
        className: 'hac-genres',
        role: 'group',
        'aria-label': 'Genre',
        children: [CHARACTERS, ...PACKS.map(p => p.genre)].map(g => jsx('button', { type: 'button', className: 'hac-genre', 'aria-pressed': g === genre, onClick: () => setGenre(g), children: g }, g))
      }),
      pack && jsx('div', {
        className: 'hac-grid',
        children: pack.items.map(({ char, name }) =>
          jsx('button', { type: 'button', className: 'hac-pick hac-glyph', title: name, 'aria-label': name, 'aria-pressed': look.emoji?.char === char, onClick: () => wear(char), children: char }, char)
        )
      })
    ]
  })
}

const withThumb = x => ({ ...x, url: svgUrl(x.definition, x.color, 64) })

/** @param {{ agent: string, onBack: () => void, onWear: (agent: string, image: string | null) => void, Face: Function, backdrop?: boolean }} props */
export function Customize({ agent, onBack, onWear, Face, backdrop }) {
  const connection = useValue(host.state.connectionId)
  const [name, setName] = useState(agent)
  const [saved, setSaved] = useState(null)
  const [look, setLook] = useState(null)
  const [undo, setUndo] = useState(null) // { image } from before the last save
  const [busy, setBusy] = useState(false)
  const [genre, setGenre] = useState(CHARACTERS)
  const { data: agents = [] } = useQuery({
    queryKey: ['hermes-avatar', 'agents', connection],
    queryFn: async () => (await host.request('profiles.list', { include_sessions: false })).profiles
  })
  const groups = useMemo(() => ({ fresh: gallery.filter(x => x.group === 'new').map(withThumb), original: gallery.filter(x => x.group === 'original').map(withThumb) }), [])

  // Start from what the agent wears now.
  useEffect(() => {
    let current = true
    setLook(null)
    setSaved(null)
    setUndo(null)
    const fallback = { definition: gallery[0].definition, color: gallery[0].color, material: 'flat' }
    pictureNow(name).then(
      image => {
        if (!current) return
        const worn = readLook(image)
        setSaved(worn)
        setLook(worn ?? fallback)
      },
      () => current && setLook(fallback)
    )
    return () => {
      current = false
    }
  }, [name, connection])

  const label = a => a?.display_name || (a?.is_default ? defaultAgentDisplayName('default') : a?.name)
  const who = label(agents.find(a => a.name === name)) ?? name
  const change = patch => setLook(now => ({ ...now, ...patch }))
  const pickCharacter = patch => setLook(now => ({ ...now, ...patch, emoji: null, material: now.material === 'emoji' ? 'flat' : now.material }))
  const run = async work => {
    setBusy(true)
    try {
      await work()
    } catch (error) {
      host.notifyError(error, `Could not save ${who}'s avatar`)
    } finally {
      setBusy(false)
    }
  }
  const save = () =>
    run(async () => {
      const before = await pictureNow(name)
      const next = { agent: name, definition: look.definition, color: look.color, eyeColor: eyeColorFor(look.color), material: look.material, ...(look.emoji && { emoji: look.emoji }) }
      await store(name, await pictureOf(next, backdrop), onWear)
      setUndo({ image: before, saved })
      setSaved(next)
    })
  const revert = () =>
    run(async () => {
      await store(name, undo.image, onWear)
      setSaved(undo.saved)
      if (undo.saved) setLook(undo.saved)
      setUndo(null)
    })

  const unchanged = sameLook(look, saved)
  const custom = look && !SWATCHES.includes(look.color)
  return jsxs('div', {
    className: 'bl-root',
    children: [
      jsxs('div', {
        className: 'bl-head',
        style: { paddingLeft: 8 },
        children: [
          jsx('button', { type: 'button', className: 'bl-icon', 'aria-label': 'Back to agents', title: 'Back to agents', onClick: onBack, children: jsx(Codicon, { name: 'arrow-left', size: '1rem' }) }),
          jsx('h2', { children: 'Customize' })
        ]
      }),
      jsx('div', {
        className: 'hac-agents',
        role: 'group',
        'aria-label': 'Agent',
        children: agents.map(a =>
          jsx('button', {
            type: 'button',
            className: 'hac-agent',
            title: label(a),
            'aria-label': label(a),
            'aria-pressed': a.name === name,
            disabled: busy,
            onClick: () => setName(a.name),
            children: jsx('span', { children: jsx(Face, { name: a.name, size: 32 }) })
          }, a.name)
        )
      }),
      // Outside the scroller, so the character stays in view while you browse.
      look && jsxs('div', { className: 'hac-top', children: [jsx(Stage, { look }), jsxs('p', { className: 'hac-who', children: [jsx('b', { children: who }), ` · ${look.definition.name}`] })] }),
      jsx('div', {
        className: 'hac-scroll',
        children: look && jsxs('div', {
          children: [
            jsx(SegmentedControl, {
              value: look.material,
              onChange: material => change({ material }),
              options: [...(look.emoji ? [{ id: 'emoji', label: 'Emoji' }] : []), { id: 'flat', label: 'Smooth' }, { id: 'fluffy', label: 'Fluffy' }, { id: 'glass', label: 'Glass' }]
            }),
            look.material === 'emoji' && jsxs('label', {
              className: 'hac-eyes',
              children: [jsx(Switch, { checked: look.emoji.eyes, size: 'xs', onCheckedChange: eyes => change({ emoji: { ...look.emoji, eyes } }) }), 'Live eyes']
            }),
            look.material !== 'emoji' && jsx('h3', { className: 'hac-label', children: 'Color' }),
            look.material !== 'emoji' && jsxs('div', {
              className: 'hac-colors',
              children: [
                ...SWATCHES.map(c => jsx('button', { type: 'button', className: 'hac-color', style: { '--c': c }, 'aria-label': `Color ${c}`, 'aria-pressed': look.color === c, onClick: () => change({ color: c }) }, c)),
                jsx('label', {
                  className: `hac-color${custom ? '' : ' hac-any'}`,
                  style: custom ? { '--c': look.color } : undefined,
                  'data-on': custom ? '' : undefined,
                  title: 'Any color',
                  children: jsx('input', { type: 'color', 'aria-label': 'Any color', value: look.color, onChange: e => change({ color: e.target.value }) })
                }, 'any')
              ]
            }),
            jsx(Genres, { look, genre, setGenre, onPick: change }),
            genre === CHARACTERS && jsx(Grid, { title: 'New', items: groups.fresh, look, onPick: pickCharacter }),
            genre === CHARACTERS && jsx(Grid, { title: 'Open Bot Avatar originals', items: groups.original, look, onPick: pickCharacter })
          ]
        })
      }),
      jsxs('div', {
        className: 'hac-foot',
        children: [
          jsx('button', { type: 'button', className: 'hac-save', disabled: !look || busy || unchanged, onClick: save, children: busy ? 'Saving…' : unchanged ? 'Saved' : `Save to ${who}` }),
          undo && jsx('button', { type: 'button', className: 'hac-undo', disabled: busy, onClick: revert, children: 'Undo' })
        ]
      })
    ]
  })
}
