// ============================================================================
// ASCII renderer — the ends of an edge
//
// Everything that asks an edge end about docks, sides, owners or names goes
// through here, so the code does not have to know what an end is made of.
// An end is a node (its docks are those of the box, see node-docks.ts) or the
// frame of a subgraph (its docks are cells of the frame line, see
// frame-docks.ts). In the second case AsciiEdge.from / .to hold only a proxy
// node for the layout (see frame-proxies.ts): the proxy is never a dock, and
// nothing outside this file may use it to tell where the edge ends.
// ============================================================================

import type { AsciiEdge, AsciiGraph, AsciiNode, AsciiSubgraph, Direction, GridCoord } from './graph-types.js'
import { dirEquals, gridCoordEquals } from './graph-types.js'
import { frontierMember } from './frame-proxies.js'
import { frameCenter, frameSideDocks, sideOfFrameCell } from './frame-docks.js'
import { isMiddleDock, sideDocks, sideOfCell } from './node-docks.js'
import { barSides, isBarState } from './compact-state.js'

/** The node at the start (leaving) or at the end of the edge: for a frame end its proxy. */
function endNode(edge: AsciiEdge, leaving: boolean): AsciiNode {
  return leaving ? edge.from : edge.to
}

/** The frame the end is, or undefined if it is a node. */
export function endFrame(edge: AsciiEdge, leaving: boolean): AsciiSubgraph | undefined {
  return leaving ? edge.fromFrame : edge.toFrame
}

/** Identity of the end: two ends with the same key are the same thing on the grid. */
export function endKey(edge: AsciiEdge, leaving: boolean): string {
  const frame = endFrame(edge, leaving)
  return frame ? `frame:${frame.id}` : endNode(edge, leaving).name
}

/** The shape the end is drawn with: that of its node, or 'frame'. */
export function endShape(edge: AsciiEdge, leaving: boolean): string {
  return endFrame(edge, leaving) ? 'frame' : endNode(edge, leaving).shape
}

/** One key for the pair of ends: edges have the same key exactly when sameEnds holds. */
export function endsKey(edge: AsciiEdge): string {
  return `${endKey(edge, true)}\u0000${endKey(edge, false)}`
}

/** Whether both edges run between the same two ends. */
export function sameEnds(a: AsciiEdge, b: AsciiEdge): boolean {
  return endKey(a, true) === endKey(b, true) && endKey(a, false) === endKey(b, false)
}

/** Whether the edges run between the same two ends in opposite directions. */
export function reverseEnds(a: AsciiEdge, b: AsciiEdge): boolean {
  return endKey(a, true) === endKey(b, false) && endKey(a, false) === endKey(b, true)
}

/** Whether either end of the edge is a frame. */
export function hasFrameEnd(edge: AsciiEdge): boolean {
  return edge.fromFrame !== undefined || edge.toFrame !== undefined
}

/** The cell at the middle of the end: the block of a node, the rectangle of a frame. */
export function endCenter(graph: AsciiGraph, edge: AsciiEdge, leaving: boolean): GridCoord {
  const frame = endFrame(edge, leaving)
  const rect = frame && graph.frames.rectOf(frame)
  return rect ? frameCenter(rect) : middleOf(graph, endNode(edge, leaving))
}

/** The cell at the middle of a node block. */
function middleOf(graph: AsciiGraph, node: AsciiNode): GridCoord {
  const { x, y } = node.gridCoord!
  return { x: x + graph.block.middle, y: y + graph.block.middle }
}

/** The cells a dock of the other end can face: the middle of its node, or of every member of its frame. */
function facedCells(graph: AsciiGraph, edge: AsciiEdge, leaving: boolean): GridCoord[] {
  const frame = endFrame(edge, leaving)
  return (frame ? frame.nodes : [endNode(edge, leaving)]).map(node => middleOf(graph, node))
}

/** Whether the end is a fork or join bar (and not a frame). */
export function isBarEnd(edge: AsciiEdge, leaving: boolean): boolean {
  return isBarState(endNode(edge, leaving)) && !endFrame(edge, leaving)
}

/** Whether the edge runs against the flow of the graph, or beside it: its end is not on a later level than its start. */
export function isAgainstFlow(graph: AsciiGraph, edge: AsciiEdge): boolean {
  const axis = graph.config.graphDirection === 'LR' ? 'x' : 'y'
  return endAnchor(graph, edge, false)[axis] <= endAnchor(graph, edge, true)[axis]
}

/**
 * Whether the edge comes back into a join (or fork) from a node below it that
 * the bar has no branches towards: the bar does not fan out, so the room under
 * it is free and the line may end on its underside, straight up into it. A bar
 * with branches below it takes such an edge on its end instead.
 */
export function entersBarFromBehind(graph: AsciiGraph, edge: AsciiEdge): boolean {
  if (edge.noUnderside || !isBarEnd(edge, false) || isBarEnd(edge, true) || !isAgainstFlow(graph, edge) || endFrame(edge, true)) return false
  const axis = graph.config.graphDirection === 'LR' ? 'x' : 'y'
  const behind = endAnchor(graph, edge, false)[axis] < endAnchor(graph, edge, true)[axis]
  return behind && !graph.bundles.some(bundle => bundle.type === 'fan-out' && bundle.edges[0]!.from === edge.to)
}

/**
 * Whether a bar takes the edge on this side: a line along the flow only on the
 * ends of the flow, where the bar is entered and left, a line against it only
 * on the ends of the bar, where it ends with its arrow (see fork-bars.ts).
 */
function barTakes(graph: AsciiGraph, edge: AsciiEdge, side: Direction): boolean {
  const { leaving, entering } = barSides(graph)
  if (entersBarFromBehind(graph, edge)) return dirEquals(side, leaving)
  const onFlowSide = dirEquals(side, leaving) || dirEquals(side, entering)
  return onFlowSide !== isAgainstFlow(graph, edge)
}

/**
 * The docks of a side of the end, the preferred one first (for a node the
 * middle one). A frame offers first the dock in line with the other end, or
 * with one of its members if that is a frame too, so two frames side by side
 * are joined by a straight line where their members stand in a row.
 */
export function endDocks(graph: AsciiGraph, edge: AsciiEdge, leaving: boolean, side: Direction): GridCoord[] {
  const frame = endFrame(edge, leaving)
  if (frame) return frameSideDocks(graph, frame, side, facedCells(graph, edge, !leaving))
  if (isBarEnd(edge, leaving) && !barTakes(graph, edge, side)) return []
  const planned = leaving && edge.fanOut && dirEquals(edge.fanOut.side, side) ? edge.fanOut.docks : 0
  return sideDocks(graph, endNode(edge, leaving), side, planned)
}

/** The side of the end a dock cell lies on, or undefined if it is no dock of the end. */
export function sideOfEndCell(graph: AsciiGraph, edge: AsciiEdge, leaving: boolean, cell: GridCoord): Direction | undefined {
  const frame = endFrame(edge, leaving)
  const rect = frame && graph.frames.rectOf(frame)
  if (rect) return sideOfFrameCell(rect, cell)
  return sideOfCell(graph, endNode(edge, leaving), cell)
}

/** Whether the cell is the preferred dock of a side of the end (for a node the middle one). */
export function isMiddleEndDock(graph: AsciiGraph, edge: AsciiEdge, leaving: boolean, cell: GridCoord): boolean {
  if (!endFrame(edge, leaving)) return isMiddleDock(graph, endNode(edge, leaving), cell)
  const side = sideOfEndCell(graph, edge, leaving, cell)
  return side !== undefined && gridCoordEquals(endDocks(graph, edge, leaving, side)[0]!, cell)
}

/**
 * The grid cell that stands for the end when the position of the other end is
 * compared to it: the block corner of a node. For a frame the other end,
 * moved into the frame's rectangle, so an end in line with the frame sees it
 * straight ahead. Before the frame lines are in the grid, the member of the
 * frame where the flow leaves or enters it stands in (see frame-proxies.ts).
 */
export function endAnchor(graph: AsciiGraph, edge: AsciiEdge, leaving: boolean): GridCoord {
  const frame = endFrame(edge, leaving)
  const rect = frame && graph.frames.rectOf(frame)
  if (frame && !rect) return frontierMember(frame, leaving, graph.config.graphDirection === 'LR' ? 'x' : 'y').gridCoord!
  if (!rect) return endNode(edge, leaving).gridCoord!
  const other = endFrame(edge, !leaving) ? endCenter(graph, edge, !leaving) : endNode(edge, !leaving).gridCoord!
  return {
    x: Math.min(Math.max(other.x, rect.x0), rect.x1),
    y: Math.min(Math.max(other.y, rect.y0), rect.y1),
  }
}

/** Name of the end for messages and reports: the text it shows in the picture, else its ID. */
export function endName(edge: AsciiEdge, leaving: boolean): string {
  const frame = endFrame(edge, leaving)
  const shown = frame ? frame.name : endNode(edge, leaving).displayLabel
  return shown?.replace(/\s+/g, ' ').trim() || (frame ? frame.id : endNode(edge, leaving).name)
}
