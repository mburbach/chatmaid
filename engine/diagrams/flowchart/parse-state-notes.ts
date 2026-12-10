import { markdownLabel } from '../../core/markdown-label.js'
import { NODE_ID, idRegex } from './parse-shared.js'
import type { StateNote } from './types.js'

// ============================================================================
// Notes of a state diagram
//
//   note right of s1 : Text
//   note left of s1
//     Text line 1
//     Text line 2
//   end note
//
// A block that is never closed by `end note` is no note: its opening line is
// ignored and the lines after it are read as usual.
// ============================================================================

const SIDE = '(left|right)'
const SINGLE_LINE_REGEX = idRegex(String.raw`^note\s+${SIDE}\s+of\s+(${NODE_ID})\s*:\s*(.*)$`, 'i')
const BLOCK_OPENER_REGEX = idRegex(String.raw`^note\s+${SIDE}\s+of\s+(${NODE_ID})\s*$`, 'i')
const BLOCK_END_REGEX = /^end\s+note$/i

/** A note read from the source and how many source lines it took. */
export interface ReadNote {
  note: StateNote
  lineCount: number
}

/** The note that starts at `lines[index]`, or undefined if no note starts there. */
export function readNoteAt(lines: string[], index: number): ReadNote | undefined {
  const line = lines[index]!
  const single = line.match(SINGLE_LINE_REGEX)
  if (single) return { note: makeNote(single[1]!, single[2]!, single[3]!), lineCount: 1 }

  const opener = line.match(BLOCK_OPENER_REGEX)
  if (!opener) return undefined
  const end = blockEnd(lines, index)
  if (end === undefined) return undefined
  const text = lines.slice(index + 1, end).join('\n')
  return { note: makeNote(opener[1]!, opener[2]!, text), lineCount: end - index + 1 }
}

/** The row of the `end note` of the block at `index`, or undefined if another note starts first or none ends it. */
function blockEnd(lines: string[], index: number): number | undefined {
  for (let i = index + 1; i < lines.length; i++) {
    if (BLOCK_END_REGEX.test(lines[i]!)) return i
    if (SINGLE_LINE_REGEX.test(lines[i]!) || BLOCK_OPENER_REGEX.test(lines[i]!)) return undefined
  }
  return undefined
}

function makeNote(side: string, target: string, text: string): StateNote {
  const lines = markdownLabel(text.trim()).split('\n').map(line => line.trim())
  return { target, side: side.toLowerCase() === 'left' ? 'left' : 'right', lines }
}
