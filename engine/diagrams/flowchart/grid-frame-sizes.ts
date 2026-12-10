// ============================================================================
// ASCII renderer — sizes of the frame lines
//
// The frame itself is one character wide or high, whatever else is asked for
// its line (see grid-size-requests.ts). The padding line inside it is the
// blank between the frame and the boxes: at least one character. It may be
// wider: where the turn of an edge lies on it, it gets the room of any line
// that edges turn on, and a title may need more (see frame-titles.ts). So it
// is given its least size only when all lines are routed.
// ============================================================================

import type { FrameGrid } from './frame-grid.js'
import type { SizeRequests } from './grid-size-requests.js'
import type { AsciiGraph } from './graph-types.js'
import { holdsOnlyBlanks } from './frame-boxes.js'

/** Size of a frame line and the least size of the padding line inside it, in characters. */
const FRAME_LINE_SIZE = 1

/** Fix the size of the frame lines. Call before anything else asks for room. */
export function requestFrameSizes(requests: SizeRequests, frames: FrameGrid): void {
  for (const { axis, index, role } of frames.allLines()) {
    if (role === 'frame') requests.fix(axis, index, FRAME_LINE_SIZE)
  }
}

/**
 * Give the padding lines their least size, as far as the routed edges have not given them more.
 * A pad line that a self edge runs on, inside the extent of its frame, gets one more character,
 * so the loop and its label keep a blank from the frame like a box does.
 * It reads the sizes asked for so far, so it must run after the room for the routed lines is requested.
 */
export function requestPadSizes(graph: AsciiGraph, requests: SizeRequests): void {
  const loopLines = selfLoopPadLines(graph)
  const closing = closingPadRows(graph)
  for (const { axis, index, role } of graph.frames.allLines()) {
    if (role !== 'pad' || (axis === 'y' && closing.has(index))) continue
    const loops = loopLines[axis].has(index)
    requests.request(axis, index, loops ? (requests.sizeOf(axis, index) ?? FRAME_LINE_SIZE) + 1 : FRAME_LINE_SIZE, 'pad')
  }
}

/**
 * The row of padding behind the content of each frame that holds only blank nodes (see shapes/blank.ts).
 * It needs no room: the row in front of the content is the one blank line such a frame has inside.
 * A row that a frame with content shares is not one of them.
 */
function closingPadRows(graph: AsciiGraph): Set<number> {
  const rects = graph.frames.allRects()
  const rows = (blank: boolean) => new Set(rects.filter(rect => holdsOnlyBlanks(rect.frame) === blank).map(rect => rect.y1 - 1))
  const shared = rows(false)
  return new Set([...rows(true)].filter(row => !shared.has(row)))
}

/**
 * The columns and rows of padding lines that the routed self edges run on, on the padding ring of a frame.
 * Frames that share a pad line (see grid-frame-lines.ts) grow together, which keeps them aligned.
 */
function selfLoopPadLines(graph: AsciiGraph): Record<'x' | 'y', Set<number>> {
  const lines = { x: new Set<number>(), y: new Set<number>() }
  for (const edge of graph.edges) {
    if (edge.from !== edge.to) continue
    for (const cell of edge.path) {
      for (const { kind } of graph.frames.padCells(cell)) {
        if (kind !== 'horizontal') lines.x.add(cell.x)
        if (kind !== 'vertical') lines.y.add(cell.y)
      }
    }
  }
  return lines
}
