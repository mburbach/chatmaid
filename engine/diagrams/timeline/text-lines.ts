// ============================================================================
// Timeline text lines
//
// Titles, time points and events may hold line breaks (<br>). Their lines
// are what gets laid out and drawn.
// ============================================================================

import { splitLines } from '../../core/multiline-draw.js'

/** The lines of a text, each trimmed; at least one line. */
export function textLines(text: string): string[] {
  return splitLines(text).map(line => line.trim())
}

/** The width of the widest line, 0 for no lines. */
export function widest(lines: readonly string[]): number {
  return Math.max(0, ...lines.map(line => line.length))
}
