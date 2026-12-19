// Model engine: upstream's generate-avatar prompt (vendored verbatim), sent through a model CLI that
// is already set up on this machine, then the same strict validation as everything else, with up to
// three repair rounds using upstream's repair brief. No API keys are read or stored here.

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { extractJson, validateStrict } from './validate.mjs'

const PROMPT_FILE = join(dirname(fileURLToPath(import.meta.url)), '../vendor/open-bot-avatar/skill/references/system-prompt.md')
export const SYSTEM_PROMPT = readFileSync(PROMPT_FILE, 'utf8').trim()

/** Same shape as upstream apps/site/src/studio/brief.ts buildBrief().full. */
export function buildBrief(description) {
  return [
    SYSTEM_PROMPT, '', '---', '',
    'Create one avatar definition from this description:', '', description.trim(), '',
    'Return only the JSON definition, nothing else.'
  ].join('\n')
}

/** Same shape as upstream buildRepairBrief().full. */
export function buildRepairBrief(source, errors) {
  return [
    SYSTEM_PROMPT, '', '---', '',
    'This avatar definition failed validation. Fix it while keeping the same character.', '',
    'Validation errors:', ...errors.map(e => `- ${e}`), '',
    'Definition:', source.trim(), '',
    'Return only the corrected JSON definition, nothing else.'
  ].join('\n')
}

function run(cmd, args, input, timeoutMs) {
  const env = { ...process.env }
  delete env.CLAUDECODE // a nested `claude -p` refuses to start inside a Claude Code session otherwise
  const res = spawnSync(cmd, args, { input, encoding: 'utf8', timeout: timeoutMs, env, maxBuffer: 8 * 1024 * 1024 })
  if (res.error) throw new Error(`${cmd} failed to run: ${res.error.message}`)
  if (res.status !== 0) {
    const tail = `${res.stdout ?? ''}\n${res.stderr ?? ''}`.trim().split('\n').slice(-4).join('\n')
    throw new Error(`${cmd} exited ${res.status}: ${tail}`)
  }
  return res.stdout
}

/** One model call. `engine` is 'hermes' (its configured default, or --model/--provider) or 'claude'. */
export function ask(prompt, { engine, model, provider, timeoutMs = 240_000 }) {
  if (engine === 'hermes') {
    const args = ['chat', '--query-file', '/dev/stdin', '--oneshot', '-Q', '--max-turns', '1']
    if (model) args.push('-m', model)
    if (provider) args.push('--provider', provider)
    return run('hermes', args, prompt, timeoutMs)
  }
  if (engine === 'claude') {
    const args = ['-p', '--output-format', 'text', '--tools', '']
    if (model) args.push('--model', model)
    return run('claude', args, prompt, timeoutMs)
  }
  throw new Error(`unknown model engine ${engine}`)
}

/**
 * @returns {{definition: object, source: string, report: string, attempts: number, log: string[]}}
 */
export function generateWithModel(persona, opts, ask_ = ask) {
  const log = []
  let prompt = buildBrief(persona)
  let lastText = ''
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    lastText = ask_(prompt, opts)
    let candidate
    let errors
    try {
      candidate = extractJson(lastText)
      const res = validateStrict(candidate)
      if (res.ok) return { definition: res.value, source: `model:${opts.engine}${opts.model ? `:${opts.model}` : ''}`, report: res.report, attempts: attempt, log }
      errors = res.errors
    } catch (err) {
      errors = [String(err.message ?? err)]
    }
    log.push(`attempt ${attempt}: ${errors.join(' | ')}`)
    // Upstream skill: stop after three failed repair rounds and report the last errors.
    prompt = buildRepairBrief(candidate ? JSON.stringify(candidate) : lastText.slice(0, 4000), errors)
  }
  const err = new Error(`model output failed validation after 3 repair rounds:\n${log.join('\n')}`)
  err.log = log
  throw err
}
