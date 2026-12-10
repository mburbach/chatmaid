// ============================================================================
// ASCII renderer — room for the titles of frames
//
// The title of a frame stands in its top frame line: `┌─ Title ─────┐`, on a
// stretch of the line that no edge crosses (see draw-subgraphs.ts). So the
// frame must be wide enough for its longest title line, and a stretch behind
// the last edge that crosses the top line must have room for it. Further
// title lines stand below the first in the same columns (see frame-title-lines.ts),
// so the padding row under the top line grows by a row for each of them.
// ============================================================================

import type { AsciiGraph, AsciiSubgraph, GridCoord } from './graph-types.js'
import type { FrameRect } from './frame-grid.js'
import type { SizeRequests } from './grid-size-requests.js'
import { gridToDrawingCoord } from './grid-coords.js'
import { longestLine, titleLines, titleRowsBelow } from './frame-title-lines.js'

/** Dashes around the title in the top frame line: `─ ` before it and ` ─` behind it. */
const TITLE_MARGIN = 4

/**
 * Widen the frames that have no stretch of their top line long enough for
 * the title (any stretch will do): the missing room goes to the padding
 * column behind the boxes, so it lengthens the last stretch. Inner frames come
 * first, so the room they got counts for the frames around them. Call once
 * the room for the lines is asked for.
 */
export function requestTitleRoom(graph: AsciiGraph, requests: SizeRequests): void {
  for (const rect of innermostFirst(graph.frames.allRects())) {
    const lines = titleLines(rect.frame)
    if (lines.length === 0) continue
    requestRowsBelow(requests, rect)
    const need = longestLine(lines) + TITLE_MARGIN
    const stretches = stretchesOf(graph, requests, rect)
    if (Math.max(...stretches) >= need) continue
    const last = stretches[stretches.length - 1]!
    requests.request('x', rect.x1 - 1, requests.width(rect.x1 - 1) + need - last, 'pad')
  }
}

/** Give the padding row under the top line a row for each further title line, besides the blank row it keeps. */
function requestRowsBelow(requests: SizeRequests, rect: FrameRect): void {
  const below = titleRowsBelow(rect.frame)
  if (below > 0) requests.request('y', rect.y0 + 1, below + 1, 'pad')
}

/** The free stretches of the top frame line in characters, from left to right: between the corners and the edges that cross it. */
function stretchesOf(graph: AsciiGraph, requests: SizeRequests, rect: FrameRect): number[] {
  const view = requests.view()
  const at = (x: number) => gridToDrawingCoord(view, { x, y: rect.y0 }).x
  const stops = [at(rect.x0), ...crossedColumns(graph, rect).map(at).sort((a, b) => a - b), at(rect.x1)]
  return stops.slice(1).map((stop, i) => stop - stops[i]! - 1)
}

/** The columns inside the top line of the frame where an edge crosses or runs along it. */
function crossedColumns(graph: AsciiGraph, rect: FrameRect): number[] {
  const columns = new Set<number>()
  for (const edge of graph.edges) {
    for (let i = 1; i < edge.path.length; i++) {
      for (const x of columnsOnRow(edge.path[i - 1]!, edge.path[i]!, rect.y0)) {
        if (x > rect.x0 && x < rect.x1) columns.add(x)
      }
    }
  }
  return [...columns]
}

/** The columns where the straight piece from `a` to `b` touches the row `y`. */
function columnsOnRow(a: GridCoord, b: GridCoord, y: number): number[] {
  if (a.y === b.y) return a.y === y ? range(a.x, b.x) : []
  return y >= Math.min(a.y, b.y) && y <= Math.max(a.y, b.y) ? [a.x] : []
}

function range(a: number, b: number): number[] {
  const first = Math.min(a, b)
  return Array.from({ length: Math.abs(a - b) + 1 }, (_, i) => first + i)
}

function innermostFirst(rects: FrameRect[]): FrameRect[] {
  const depth = (frame: AsciiSubgraph): number => (frame.parent === null ? 0 : 1 + depth(frame.parent))
  return [...rects].sort((a, b) => depth(b.frame) - depth(a.frame))
}
