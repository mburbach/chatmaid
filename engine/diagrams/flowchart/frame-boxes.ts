// ============================================================================
// ASCII renderer — the drawing rectangles of the frames
//
// The frame lines are lines of the grid (see grid-frame-lines.ts), so the
// rectangle of a frame in characters is just where its four lines are drawn.
// ============================================================================

import type { AsciiGraph, AsciiSubgraph } from './graph-types.js'
import { gridToDrawingCoord } from './grid-coords.js'

/** Set the border rectangle of every frame from its frame lines. Call after the sizes are settled. */
export function layoutFrameBoxes(graph: AsciiGraph): void {
  for (const { frame, x0, x1, y0, y1 } of graph.frames.allRects()) {
    const from = gridToDrawingCoord(graph, { x: x0, y: y0 })
    const to = gridToDrawingCoord(graph, { x: x1, y: y1 })
    Object.assign(frame, { minX: from.x, minY: from.y, maxX: to.x, maxY: to.y })
    if (isFlatEmpty(graph, frame)) centerFlat(frame)
  }
}

/** The height of an empty frame inside: its title row, one blank line and its bottom row. */
const FLAT_FRAME_HEIGHT = 2

/** Whether the frame holds only blank nodes and nothing else (edge, note) is bound to it. */
function isFlatEmpty(graph: AsciiGraph, frame: AsciiSubgraph): boolean {
  return holdsOnlyBlanks(frame)
    && !graph.edges.some(edge => edge.fromFrame === frame || edge.toFrame === frame)
    && !graph.notes.some(note => note.anchor === frame)
}

/** An empty frame stays three rows high when it shares its rank with taller boxes: it stands in the middle of them, like a smaller box. */
function centerFlat(frame: AsciiSubgraph): void {
  const top = frame.minY + Math.ceil((frame.maxY - frame.minY - FLAT_FRAME_HEIGHT) / 2)
  Object.assign(frame, { minY: top, maxY: top + FLAT_FRAME_HEIGHT })
}

/** Whether the frame holds nothing but blank nodes: an empty composite state (see shapes/blank.ts). */
export function holdsOnlyBlanks(frame: AsciiSubgraph): boolean {
  return frame.children.length === 0 && frame.nodes.every(node => node.shape === 'blank')
}
