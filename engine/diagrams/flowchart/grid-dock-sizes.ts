// ============================================================================
// ASCII renderer — room for the docks beside the middle of a side
//
// The fine lines of a block have no width or height (see fine-lines.ts), so
// a grid without docks beside the middle draws as before. Once an edge docks
// on a fine line, that line and the other fine line of its block get room:
// the lines at the docks of a side then stand a blank apart from each other
// and from the corners of the box, and the middle dock stays in the middle
// of the box. Columns and rows are global, so every box on them grows alike.
// ============================================================================

import type { AsciiGraph } from './graph-types.js'
import type { SizeAxis, SizeRequests } from './grid-size-requests.js'

/** Characters a used fine line gets: one for the line, one for the blank beside it. */
export const DOCK_LANE = 2

/**
 * Give every used fine line and the other fine line of its block room for a
 * line, both the same, so the box keeps its middle. A label on such a line
 * gets its room elsewhere (see side-line-labels.ts).
 */
export function requestDockLanes(graph: AsciiGraph, requests: SizeRequests): void {
  for (const axis of ['x', 'y'] as const) {
    const used = axis === 'x' ? graph.fineLines.columns.usedLines() : graph.fineLines.rows.usedLines()
    for (const { line, partner } of used) {
      const room = Math.max(DOCK_LANE, requests.size(axis, line), requests.size(axis, partner))
      requests.request(axis, line, room, 'dock-lane')
      requests.request(axis, partner, room, 'dock-lane')
    }
  }
}
