// ============================================================================
// ASCII renderer — the edge that runs past a note
//
// A note can stand in the gap between its anchor and the state beside it, the
// very gap an edge between the two crosses. The edge then runs straight along
// the row where the two boxes meet, and the note stands above that row, so
// the edge needs no detour around the note. This file finds that row: the
// middle row of the state at the other end of the edge (for a state the
// anchor's own, as the boxes line up).
// ============================================================================

import type { AsciiEdge, AsciiGraph, AsciiNode, NoteAnchor, NoteStack } from './graph-types.js'
import { endFrame } from './edge-ends.js'
import { anchorRows, isFrameAnchor } from './note-anchor.js'

/** Whether the end of the edge (the leaving one or the entering one) is the anchor. */
function endIsAnchor(edge: AsciiEdge, leaving: boolean, anchor: NoteAnchor): boolean {
  const frame = endFrame(edge, leaving)
  if (isFrameAnchor(anchor)) return frame === anchor
  return frame === undefined && (leaving ? edge.from : edge.to) === anchor
}

/** The states at the far end of the edges that leave or enter the anchor; a frame at the far end does not count. */
function partnersOf(graph: AsciiGraph, anchor: NoteAnchor): AsciiNode[] {
  return graph.edges.flatMap(edge => [true, false].flatMap(leaving => {
    const isPartnerEnd = endIsAnchor(edge, leaving, anchor) && endFrame(edge, !leaving) === undefined
    return isPartnerEnd ? [leaving ? edge.to : edge.from] : []
  }))
}

/** Whether the block of the state stands right behind the column of the stack, on the side of the notes. */
function standsBehindColumn(graph: AsciiGraph, stack: NoteStack, partner: AsciiNode): boolean {
  const { x } = partner.gridCoord!
  return stack.side === 'right' ? x === stack.column + 1 : x + graph.block.last === stack.column - 1
}

/**
 * The grid row of the straight edge between the anchor and the state behind
 * the column of the stack, or undefined if no edge crosses that gap. The row
 * lies inside the anchor and below its first row, which leaves room for the note.
 */
export function straightEdgeRow(graph: AsciiGraph, stack: NoteStack): number | undefined {
  const inside = anchorRows(graph, stack.anchor).slice(1, -1)
  return partnersOf(graph, stack.anchor)
    .filter(partner => standsBehindColumn(graph, stack, partner))
    .map(partner => partner.gridCoord!.y + graph.block.middle)
    .find(row => inside.includes(row))
}
