// Turns hints into the text the user and Claude read: the message with the
// line number in the original source and the line itself below it.

import { clip } from '../../engine/core/clip.js'
import { show } from './common.js'
import type { SyntaxHint } from './hint.js'

/**
 * `Line 3: message` and below it the line as `    3 | text`.
 * `text` is the normalized text, `headerLine` the line of its header in the
 * original source (see prepare in source.ts).
 */
export function formatHint(hint: SyntaxHint, text: string, headerLine: number): string {
  const original = headerLine + hint.line - 1
  const shown = show(text.split('\n')[hint.line - 1] ?? '')
  return `Line ${original}: ${hint.message}\n    ${original} | ${shown}`
}

/** All hints together may take this many characters, more would flood the answer to Claude. */
export const MAX_HINT_CHARS = 5000
const MORE_LINE_RESERVE = 30
/** One hint may take this many characters, so a single long one cannot use up the whole budget. */
const MAX_HINT_LENGTH = 500

/** Keeps as many hints as fit into MAX_HINT_CHARS; a last line tells how many were left out. */
export function limitHints(all: string[]): string[] {
  const hints = all.map(hint => clip(hint, MAX_HINT_LENGTH))
  let used = 0
  const kept: string[] = []
  for (const hint of hints) {
    used += bulletList([hint]).join('\n').length + 1
    if (used > MAX_HINT_CHARS - MORE_LINE_RESERVE && kept.length > 0) break
    kept.push(hint)
  }
  const left = hints.length - kept.length
  return left > 0 ? [...kept, `… and ${left} more`] : kept
}

/** Hints as a bulleted list; the lines of a multi-line hint stay under its text. */
export function bulletList(hints: string[]): string[] {
  return hints.flatMap(hint => hint.split('\n').map((row, index) => (index === 0 ? `- ${row}` : `  ${row}`)))
}
