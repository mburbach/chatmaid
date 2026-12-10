// ============================================================================
// ASCII renderer — what a note belongs to
//
// A note stands beside a state with a box or beside a composite state, which
// is a frame. This file answers the questions the layout and the drawing ask
// of either: its name, the grid rows it spans, where it stands on the canvas,
// and which frames enclose it.
// ============================================================================

import type { AsciiGraph, AsciiNode, AsciiSubgraph, NoteAnchor } from './graph-types.js'

/** Whether the anchor is a composite state (a frame) and not a state with a box. */
export function isFrameAnchor(anchor: NoteAnchor): anchor is AsciiSubgraph {
  return 'nodes' in anchor
}

/** The name the hints call the anchor by. */
export function anchorLabel(anchor: NoteAnchor): string {
  return isFrameAnchor(anchor) ? anchor.name : anchor.displayLabel
}

/** The first and last grid column of the anchor, (a frame must have its rectangle in the grid). */
export function anchorColumns(graph: AsciiGraph, anchor: NoteAnchor): { first: number; last: number } {
  if (isFrameAnchor(anchor)) {
    const rect = graph.frames.rectOf(anchor)!
    return { first: rect.x0, last: rect.x1 }
  }
  return { first: anchor.gridCoord!.x, last: anchor.gridCoord!.x + graph.block.last }
}

/** The grid rows the anchor spans: the block of a state, the whole rectangle of a frame. */
export function anchorRows(graph: AsciiGraph, anchor: NoteAnchor): number[] {
  const first = isFrameAnchor(anchor) ? graph.frames.rectOf(anchor)!.y0 : anchor.gridCoord!.y
  const size = isFrameAnchor(anchor) ? graph.frames.rectOf(anchor)!.y1 - first + 1 : graph.block.size
  return Array.from({ length: size }, (_, i) => first + i)
}

/** Top row and height of the anchor on the canvas, once the sizes are settled. */
export function anchorSpan(anchor: NoteAnchor): { top: number; height: number } {
  if (isFrameAnchor(anchor)) return { top: anchor.minY, height: anchor.maxY - anchor.minY + 1 }
  return { top: anchor.drawingCoord!.y, height: anchor.drawing![0]!.length }
}

/** The innermost frame that holds the state: the one of those holding it that has no child holding it too. */
function innermostFrameOf(graph: AsciiGraph, node: AsciiNode): AsciiSubgraph | null {
  const holding = graph.subgraphs.filter(sg => sg.nodes.includes(node))
  return holding.find(sg => !sg.children.some(child => holding.includes(child))) ?? null
}

/** The frames that enclose the anchor, innermost first. */
export function enclosingFrames(graph: AsciiGraph, anchor: NoteAnchor): AsciiSubgraph[] {
  const start = isFrameAnchor(anchor) ? anchor.parent : innermostFrameOf(graph, anchor)
  const chain: AsciiSubgraph[] = []
  for (let frame = start; frame; frame = frame.parent) chain.push(frame)
  return chain
}
