// ============================================================================
// Pie parser
//
// Parses Mermaid pie syntax into a typed Pie.
//
//   pie showData title Arbeitszeit
//     "Entwicklung" : 42
//     "Meetings" : 25.5
//
// `title` may stand on the header line or on its own line. accTitle and
// accDescr (also the block form with braces) are read and ignored. A line that
// is not a slice, a negative value and a label that came before are reported
// and left out, like Mermaid does not draw them.
// ============================================================================

import type { Pie, Slice } from './types.js'
import { clip } from '../../core/clip.js'

/** Called with the message and the index of the offending line in the parsed lines. */
export type Warn = ((message: string, lineIndex: number) => void) | undefined

const QUOTED = String.raw`"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'`
const SLICE = new RegExp(String.raw`^(?:${QUOTED})\s*:\s*(-?\d+(?:\.\d+)?)\s*(?:%%.*)?$`)
const HEADER = /^pie\b\s*(showData\b)?\s*(?:title\b\s*(.*?))?\s*(?:%%.*)?$/i
const TITLE = /^title(?:\s+(.*?))?\s*(?:%%.*)?$/i
const ACCESSIBILITY = /^acc(?:Title|Descr)\b/

interface ParseState {
  pie: Pie
  warn: Warn
  /** Inside `accDescr { ... }`. */
  inDescription: boolean
  /** Labels taken so far, for the duplicate check. */
  labels: Set<string>
}

/** Skips the lines of an accessibility description; true if the line was one. */
function skipAccessibility(state: ParseState, line: string): boolean {
  if (state.inDescription) {
    if (line.includes('}')) state.inDescription = false
    return true
  }
  if (!ACCESSIBILITY.test(line)) return false
  state.inDescription = /^accDescr\s*\{/.test(line) && !line.includes('}')
  return true
}

/** The label without its escapes, as Langium reads Mermaid's STRING: \" is ", \\ is \. */
function unescape(quoted: string): string {
  return quoted.replace(/\\(.)/g, '$1')
}

function addSlice(state: ParseState, match: RegExpMatchArray, lineIndex: number): void {
  const label = unescape(match[1] ?? match[2] ?? '')
  const written = match[3]!
  const value = Number(written)
  if (value < 0) {
    state.warn?.(`"${clip(label)}" has invalid value: ${clip(written)}. Negative values are not allowed in pie charts, the slice is left out`, lineIndex)
  } else if (state.labels.has(label)) {
    state.warn?.(`"${clip(label)}" is already a slice, the second one is left out`, lineIndex)
  } else {
    state.labels.add(label)
    state.pie.slices.push({ label, value, written } satisfies Slice)
  }
}

function readLine(state: ParseState, line: string, lineIndex: number): void {
  if (skipAccessibility(state, line)) return
  const title = line.match(TITLE)
  if (title) {
    state.pie.title = title[1] || undefined
    return
  }
  const slice = line.match(SLICE)
  if (slice) addSlice(state, slice, lineIndex)
  else state.warn?.(`Line is not a slice, expected "Label" : value, "${clip(line)}" is left out`, lineIndex)
}

/** Parse a Mermaid pie chart from its trimmed lines, the header line first. */
export function parsePie(lines: string[], warn?: Warn): Pie {
  const [header = '', ...body] = lines
  const head = header.match(HEADER)
  const state: ParseState = { pie: { title: head?.[2] || undefined, showData: head?.[1] !== undefined, slices: [] }, warn, inDescription: false, labels: new Set() }
  body.forEach((line, i) => readLine(state, line, i + 1))
  return state.pie
}
