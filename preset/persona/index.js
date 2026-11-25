import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Cordis plugin name. */
export const name = 'learning-persona'

/** The prompt registry this row contributes to. */
export const inject = ['systemPrompt']

/** Last successfully read persona file, keyed by mtime and size. */
const cache = { mtimeMs: -1, size: -1, text: '' }

/** Last successfully read roster, keyed by mtime and size. */
const rosterCache = { mtimeMs: -1, size: -1, teachers: [] }

/** DSH home, matching the learning-board Host half. */
function dshHome() {
  const configured = (process.env.DSH_HOME ?? '').trim()
  return configured === '' ? join(homedir(), '.dsh') : configured
}

/** Global learning persona written by the 学习板块 UI. */
function personaFile() {
  return join(dshHome(), 'data', 'learning-board', 'persona.md')
}

/**
 * Read the persona synchronously: prompt sections are rendered synchronously,
 * and the file is small. Missing or unreadable files contribute nothing; a
 * failure must never prevent a session from starting.
 */
function personaText() {
  try {
    const file = personaFile()
    const stat = statSync(file)
    if (stat.mtimeMs === cache.mtimeMs && stat.size === cache.size) return cache.text
    const text = readFileSync(file, 'utf8')
    cache.mtimeMs = stat.mtimeMs
    cache.size = stat.size
    cache.text = text
    return text
  } catch (error) {
    cache.mtimeMs = -1
    cache.size = -1
    cache.text = ''
    return ''
  }
}

/**
 * Register the global learning persona as a system-prompt section owned by the
 * learning preset scope. Only sessions created with the `learning` preset mount
 * this plugin, so other work in the same workspace is unaffected.
 *
 * `DEPLOYMENT_PERSONA_PREFIX` (order 0) places the text at the start of the
 * assembled system prompt, after the harness identity and before every tool and
 * guidance section. The file content is kept literal (`interpolate: false`).
 */
/**
 * Per-course addendum from the learning board roster, matched by the Session's
 * working directory. Only the active course contributes; no match adds nothing.
 * A missing or broken roster must never prevent a session from starting.
 */
function courseAddendum(cwd) {
  const target = normalizePath(cwd)
  if (target === '') return ''
  try {
    const file = join(dshHome(), 'data', 'learning-board', 'roster.json')
    const stat = statSync(file)
    if (stat.mtimeMs !== rosterCache.mtimeMs || stat.size !== rosterCache.size) {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      rosterCache.mtimeMs = stat.mtimeMs
      rosterCache.size = stat.size
      rosterCache.teachers = Array.isArray(parsed.teachers) ? parsed.teachers : []
    }
    for (const teacher of rosterCache.teachers) {
      const workspace = normalizePath(teacher.workspace)
      if (workspace === '') continue
      if (target !== workspace && !target.startsWith(workspace + '/')) continue
      const addendum = typeof teacher.addendum === 'string' ? teacher.addendum.trim() : ''
      return addendum
    }
    return ''
  } catch (error) {
    rosterCache.mtimeMs = -1
    rosterCache.size = -1
    rosterCache.teachers = []
    return ''
  }
}

/** One comparable form for Windows and POSIX paths. */
function normalizePath(value) {
  if (typeof value !== 'string') return ''
  const slashed = value.replace(/\\/g, '/').replace(/\/+$/, '')
  return slashed.toLowerCase()
}

export function apply(ctx) {
  ctx.systemPrompt.section({
    name: 'learning-persona',
    order: ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
    text: (context) => {
      const base = personaText()
      if (base === '') return ''
      const cwd = context !== undefined && context.session !== undefined
        ? context.session.header.cwd
        : undefined
      const addendum = courseAddendum(cwd)
      if (addendum === '') return base
      return base + '\n\n# 本课程补充设定\n\n' + addendum
    },
    interpolate: false,
  })
}
