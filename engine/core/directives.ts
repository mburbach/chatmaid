// ============================================================================
// Directives — the diagram configuration inside Mermaid text
//
// Mermaid takes settings from `%%{init: {...}}%%` directives (anywhere in the
// text) and from the `config:` map of the frontmatter. Both are read into one
// plain object; a directive wins over the frontmatter, later directives win
// over earlier ones, nested maps are merged. Nothing here throws: what cannot
// be read is reported and left out.
// ============================================================================

import { clip } from './clip.js'

export type DiagramConfig = Record<string, unknown>

export interface ConfigRead {
  config: DiagramConfig
  /** The text with every directive blanked (its line breaks stay, so line numbers hold). */
  text: string
  warnings: string[]
}

const DIRECTIVE = /%%\{\s*(\w+)\s*:?\s*([\s\S]*?)\}%%/g
const INIT_NAMES = new Set(['init', 'initialize'])
/** Maps nested deeper than this are left out of the settings (a hostile text can nest thousands). */
export const MAX_CONFIG_DEPTH = 20
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
/** A string (either quote) or an unquoted key; strings come first so their content stays untouched. */
const JSON_TOKEN = /"(?:[^"\\]|\\.)*"|'((?:[^'\\]|\\.)*)'|([A-Za-z_$][\w$-]*)(?=\s*:)/g

function isMap(value: unknown): value is DiagramConfig {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Merges `source` into `target`, maps deeply; the values of `source` win.
 * Maps below MAX_CONFIG_DEPTH are not merged, so the recursion stays shallow.
 */
export function mergeConfig(target: DiagramConfig, source: DiagramConfig, depth = 1): DiagramConfig {
  for (const [key, value] of Object.entries(source)) {
    if (UNSAFE_KEYS.has(key)) continue
    const current = target[key]
    if (isMap(value) && isMap(current)) {
      if (depth < MAX_CONFIG_DEPTH) target[key] = mergeConfig(current, value, depth + 1)
    }
    else target[key] = value
  }
  return target
}

/** Cuts off the maps nested deeper than MAX_CONFIG_DEPTH, in place. Returns true if it cut something. */
export function trimDepth(map: DiagramConfig, depth = 1): boolean {
  let cut = false
  for (const [key, value] of Object.entries(map)) {
    if (!isMap(value)) continue
    if (depth >= MAX_CONFIG_DEPTH) {
      delete map[key]
      cut = true
    }
    else if (trimDepth(value, depth + 1)) cut = true
  }
  return cut
}

/** Trims a read settings object and reports it when something was cut off. */
function withinDepth(map: DiagramConfig, warnings: string[]): DiagramConfig {
  if (trimDepth(map)) warnings.push(`Settings nested deeper than ${MAX_CONFIG_DEPTH} levels, the deeper part is left out.`)
  return map
}

/** JSON with single quotes and unquoted keys made into strict JSON. */
function toStrictJson(text: string): string {
  return text.replace(JSON_TOKEN, (token, single: string | undefined, key: string | undefined) => {
    if (key !== undefined) return JSON.stringify(key)
    if (single !== undefined) return JSON.stringify(single.replace(/\\'/g, "'"))
    return token
  })
}

/** The object of one init directive, or a message why it is none. */
function parseDirectiveArgs(args: string): { value: DiagramConfig } | { error: string } {
  try {
    const value: unknown = JSON.parse(toStrictJson(args.trim()))
    return isMap(value) ? { value } : { error: 'the settings are not an object' }
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) }
  }
}

function readDirectives(text: string, warnings: string[]): { config: DiagramConfig; text: string } {
  const config: DiagramConfig = {}
  const blanked = text.replace(DIRECTIVE, (directive, name: string, args: string) => {
    if (INIT_NAMES.has(name)) {
      const parsed = parseDirectiveArgs(args)
      if ('error' in parsed) warnings.push(`The %%{${clip(name)}}%% directive cannot be read, left out: ${clip(parsed.error)}`)
      else mergeConfig(config, withinDepth(parsed.value, warnings))
    }
    return directive.replace(/[^\n]/g, '')
  })
  return { config, text: blanked }
}

// --- Frontmatter -----------------------------------------------------------

const FRONTMATTER = /^---\n([\s\S]*?)\n---(?:\n|$)/
const ENTRY = /^( *)("[^"]*"|'[^']*'|[\w.-]+)[ \t]*:(?:[ \t]+(.*?))?[ \t]*$/

function unquoteKey(key: string): string {
  return /^["']/.test(key) ? key.slice(1, -1) : key
}

/** A YAML scalar: number, true or false, quoted or plain text. */
function parseScalar(raw: string): unknown {
  const quoted = raw.match(/^(?:"([^"]*)"|'([^']*)')\s*(?:#.*)?$/)
  if (quoted) return quoted[1] ?? quoted[2]
  const value = raw.replace(/\s+#.*$/, '').trim()
  if (value === 'true') return true
  if (value === 'false') return false
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value)
  return value
}

/** The lines of the block under `config:` (indented, blank lines and comments dropped), or undefined without one. */
function configBlock(frontmatter: string): string[] | undefined {
  const lines = frontmatter.split('\n')
  const start = lines.findIndex(line => /^config\s*:\s*$/.test(line))
  if (start < 0) return undefined
  const block: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) break
    block.push(line)
  }
  return block
}

/** The nested `key: value` lines as a map; an entry without a value opens a map one level deeper. */
function parseIndentedMap(block: string[], warnings: string[]): DiagramConfig {
  const root: DiagramConfig = {}
  const stack: { indent: number; map: DiagramConfig }[] = [{ indent: -1, map: root }]
  for (const line of block) {
    const match = line.match(ENTRY)
    if (!match) {
      warnings.push(`Frontmatter line cannot be read, left out: "${clip(line)}"`)
      continue
    }
    const indent = match[1]!.length
    while (stack[stack.length - 1]!.indent >= indent) stack.pop()
    const key = unquoteKey(match[2]!)
    const unsafe = UNSAFE_KEYS.has(key)
    const parent = stack[stack.length - 1]!.map
    if (match[3] === undefined || match[3] === '') {
      // An unsafe key still opens a level, so its children are dropped with it
      const child: DiagramConfig = {}
      if (!unsafe) parent[key] = child
      stack.push({ indent, map: child })
    }
    else if (!unsafe) parent[key] = parseScalar(match[3])
  }
  return root
}

function readFrontmatter(text: string, warnings: string[]): DiagramConfig {
  const front = text.match(FRONTMATTER)
  const block = front ? configBlock(front[1]!) : undefined
  return block ? withinDepth(parseIndentedMap(block, warnings), warnings) : {}
}

/** Reads the settings of a diagram: the frontmatter first, the init directives over it. */
export function readDiagramConfig(text: string): ConfigRead {
  const warnings: string[] = []
  const directives = readDirectives(text, warnings)
  // Like prepare: directives and blank lines before the frontmatter do not count
  const fromFrontmatter = readFrontmatter(directives.text.trimStart(), warnings)
  return { config: mergeConfig(fromFrontmatter, directives.config), text: directives.text, warnings }
}
