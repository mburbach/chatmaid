// ============================================================================
// ASCII renderer — the lines of a frame title
//
// The title of a frame stands as its author broke it (`<br/>` in the text):
// the first line in the top frame line, every further line in the row below
// it, inside the frame, left aligned with the first. Those rows are part of the
// padding row inside the top of the frame, which grows by one row for each
// further line; the lines that run on it keep to its last row, under the title.
// The canvas is drawn as TD or LR and mirrored afterwards for BT and RL (see
// direction-flip.ts), so the lines are laid out against the mirror: in BT the
// title stands in the lower frame line with its last line, the others above it
// in reading order; in RL all lines end at the same column before the flip, so
// they start at the same column after it.
// Lanes (swimlanes) draw their title the same way: they are frames like the others.
// ============================================================================

import type { AsciiGraph, AsciiSubgraph } from './graph-types.js'
import { splitLines } from '../../core/multiline-draw.js'

/** The lines of the title as written into the frame: none for a title of blanks. */
export function titleLines(frame: AsciiSubgraph): string[] {
  return splitLines(frame.name).map(line => line.trim()).filter(line => line !== '')
}

/** Characters of the longest title line. */
export function longestLine(lines: string[]): number {
  return Math.max(0, ...lines.map(line => line.length))
}

/** How many rows below the top frame line the title takes: one for each line but the first. */
export function titleRowsBelow(frame: AsciiSubgraph): number {
  return Math.max(0, titleLines(frame).length - 1)
}

/** The lines in the order they are drawn, top row first: reversed for BT, whose mirror turns the rows upside down. */
export function inDrawingOrder(graph: AsciiGraph, lines: string[]): string[] {
  return graph.config.mirror === 'y' ? [...lines].reverse() : lines
}

/** Where a title line starts in a stretch of the top frame line: at its start, in RL at its end (a title of several lines only), as the mirror makes it the start. */
export function lineStart(graph: AsciiGraph, run: { start: number; length: number }, line: string, lineCount: number): number {
  return graph.config.mirror === 'x' && lineCount > 1 ? run.start + run.length - line.length : run.start
}
