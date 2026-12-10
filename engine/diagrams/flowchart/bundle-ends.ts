// ============================================================================
// ASCII renderer — the shared end of a bundle
//
// A bundle has one shared end, the target of a fan-in or the source of a
// fan-out: a node or a subgraph frame (see edge-ends.ts). Every question about
// where it lies, for the tracks and for the junction, is answered here, so
// both agree on the same place.
// ============================================================================

import type { AsciiGraph, EdgeBundle, GridCoord } from './graph-types.js'
import { Down, Left, Right, Up } from './graph-types.js'
import { endAnchor, endCenter, endDocks, endFrame, endName } from './edge-ends.js'

/** Whether the shared end is where the edges start (fan-out) or where they end (fan-in). */
export function sharedLeaving(bundle: EdgeBundle): boolean {
  return bundle.type === 'fan-out'
}

/** Name of the shared end for reports. */
export function sharedName(bundle: EdgeBundle): string {
  return endName(bundle.edges[0]!, sharedLeaving(bundle))
}

/**
 * The grid line (TD) at which the edges of the bundle meet the shared end: its
 * last line for a fan-out, its first for a fan-in. For a frame that is the
 * frame line once it is in the grid, before that the line of the member where
 * the flow leaves or enters the frame.
 */
export function sharedLine(graph: AsciiGraph, bundle: EdgeBundle): number {
  const edge = bundle.edges[0]!
  const leaving = sharedLeaving(bundle)
  const frame = endFrame(edge, leaving)
  const rect = frame && graph.frames.rectOf(frame)
  if (rect) return leaving ? rect.y1 : rect.y0
  const y = endAnchor(graph, edge, leaving).y
  return leaving ? y + graph.block.last : y
}

/**
 * The dock of the shared end where the trunk of the bundle sits. A node offers
 * its middle dock. A frame offers the docks in line with its members; of these
 * the one nearest to the middle of the frame, the leftmost of equals, so the
 * place does not depend on the order of the edges.
 */
export function sharedDock(graph: AsciiGraph, bundle: EdgeBundle): GridCoord {
  const edge = bundle.edges[0]!
  const leaving = sharedLeaving(bundle)
  const td = graph.config.graphDirection === 'TD'
  const side = leaving ? (td ? Down : Right) : (td ? Up : Left)
  const docks = endDocks(graph, edge, leaving, side)
  if (!endFrame(edge, leaving)) return docks[0]!
  const center = endCenter(graph, edge, leaving)
  const distance = (dock: GridCoord) => Math.abs(dock.x - center.x) + Math.abs(dock.y - center.y)
  return [...docks].sort((a, b) => distance(a) - distance(b) || a.x - b.x || a.y - b.y)[0]!
}
