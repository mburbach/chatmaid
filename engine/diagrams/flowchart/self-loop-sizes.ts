// ============================================================================
// ASCII renderer — room for the labels of self edges
//
// A self edge is a bracket (see self-loops.ts): out of its first dock, along
// a piece beside the box, back to its second dock.
//
// The label stands outside the bracket, which stays as narrow as without a
// label. In TD right of the piece, in LR below the bracket:
//
//   TD:  ├──┐          LR:  ┬  ▲
//        │  │ label        └──┘
//        │◄─┘              label
//
// The docks lie on fine lines, which have only the room of a dock lane (see
// grid-dock-sizes.ts). In TD the lines of the two docks grow until the rows
// of the label fit between them, so a label of many rows makes its bracket
// higher. Only these two lines grow, not their partners.
// ============================================================================

import { maxLineWidth, splitLines, wrapLabel } from '../../core/multiline-draw.js'
import type { AsciiEdge, AsciiGraph } from './graph-types.js'
import { gridToDrawingCoord } from './grid-coords.js'
import type { SizeAxis, SizeRequests } from './grid-size-requests.js'

/** Whether the edge is a routed self edge with a label. */
function isLabelledLoop(edge: AsciiEdge): boolean {
  return edge.from === edge.to && edge.text.length > 0 && edge.path.length >= 4
}

/** Whether the piece beside the box of the loop is horizontal (LR) rather than vertical (TD). */
export function isHorizontalLoop(edge: AsciiEdge): boolean {
  return edge.path[1]!.y === edge.path[2]!.y
}

/**
 * Let the label of a self edge stand on the piece beside the box, the second
 * one of its path, and ask for its room: the column of a vertical piece is
 * as wide as the label beside it, the row of a horizontal piece as high as
 * the label below it. Returns false for an edge that is no labelled loop.
 */
export function placeLoopLabel(graph: AsciiGraph, requests: SizeRequests, edge: AsciiEdge): boolean {
  if (!isLabelledLoop(edge)) return false
  const [, from, to] = edge.path as [unknown, ...AsciiEdge['path']]
  edge.labelLine = [from!, to!]
  if (!isHorizontalLoop(edge)) {
    requestColumnForVerticalLabel(graph, requests, edge, from!.x)
  } else {
    // The piece stands next to the box (see FineLines.markLeg); below it come the rows of the label and a blank
    graph.fineLines.rows.markLeg(from!.y)
    requestRowsBelowBracket(graph, requests, edge)
  }
  return true
}

/** Ask for the rows below the piece of a horizontal loop: the labels of its box one below the other, the piece and a blank. */
function requestRowsBelowBracket(graph: AsciiGraph, requests: SizeRequests, edge: AsciiEdge): void {
  requests.request('y', edge.path[1]!.y, stackedLabelRows(graph, edge) + LEG_CELLS + 1, 'label')
}

/**
 * The rows the labels of the horizontal loops of the node need below the
 * brackets. Their brackets stand side by side and a label may be wider than
 * its bracket, so a label that meets another one stands a few rows lower
 * (see draw-labels.ts).
 */
export function stackedLabelRows(graph: AsciiGraph, edge: AsciiEdge): number {
  const loops = graph.edges.filter(e => e.from === edge.from && isLabelledLoop(e))
  return loops.reduce((sum, loop) => sum + splitLines(loop.text).length, 0)
}

/**
 * The label of a vertical piece stands right of it, outside the bracket. The
 * piece stands next to the box (see FineLines.markLeg), and the column is as
 * wide as the piece, a blank, the label and a blank after it.
 */
function requestColumnForVerticalLabel(graph: AsciiGraph, requests: SizeRequests, edge: AsciiEdge, column: number): void {
  graph.fineLines.columns.markLeg(column)
  requests.request('x', column, maxLineWidth(edge.text) + MOUTH_BLANKS + LEG_CELLS, 'label')
}

/** Blanks between the piece and the label and after the label, in cells. */
const MOUTH_BLANKS = 2

/** The cells of the piece and the blank after it in its column (see grid-coords.ts). */
const LEG_CELLS = 2

/** Give the labels of all self edges the room between the docks of their loops. Call after the dock lanes got theirs. */
export function requestLoopLabelRoom(graph: AsciiGraph, requests: SizeRequests): void {
  const loops = graph.edges.filter(isLabelledLoop)
  const horizontal = loops.filter(isHorizontalLoop)
  // Breaking changes the rows of the labels, so all loops of a box ask for their rows again after it
  horizontal.forEach(edge => wrapBeforeFixedLine(graph, requests, edge))
  horizontal.forEach(edge => requestRowsBelowBracket(graph, requests, edge))
  horizontal.forEach(edge => requestRoomRightOfBox(graph, requests, edge))
  for (const edge of loops.filter(e => !isHorizontalLoop(e))) {
    growDocksApart(requests, edge)
    requestRoomBesideLines(graph, requests, edge)
  }
}

/**
 * The label of a vertical loop shares its column with the labels of other
 * edges that run along it (a loop beside a box that has a line to its
 * neighbour). Each of those whose rows meet the rows of the loop label needs its own width there, so the column gets the
 * sum.
 */
function requestRoomBesideLines(graph: AsciiGraph, requests: SizeRequests, edge: AsciiEdge): void {
  const column = edge.path[1]!.x
  const rows = [edge.path[0]!.y, edge.path[edge.path.length - 1]!.y]
  const inRows = (other: AsciiEdge) => other.labelLine[0]!.y >= Math.min(...rows) && other.labelLine[0]!.y <= Math.max(...rows)
  const neighbours = graph.edges.filter(other => other !== edge && other.text.length > 0 && runsAlong(other, column) && inRows(other))
  if (neighbours.length === 0) return
  const room = neighbours.reduce((sum, other) => sum + maxLineWidth(other.text) + MOUTH_BLANKS, 0)
  requests.request('x', column, maxLineWidth(edge.text) + MOUTH_BLANKS + LEG_CELLS + room, 'label')
}

/** Whether the label line of the edge is a horizontal piece through the column. */
function runsAlong(edge: AsciiEdge, column: number): boolean {
  const [a, b] = edge.labelLine
  return a !== undefined && b !== undefined && a.y === b.y && Math.min(a.x, b.x) <= column && column <= Math.max(a.x, b.x)
}

/** How far apart the docks of a vertical loop must be: the rows of the label and a line. */
function neededDistance(edge: AsciiEdge): number {
  return splitLines(edge.text).length + 1
}

/** Make the lines of the two docks of the loop larger, one step at a time, until the rows of the label fit between them. */
function growDocksApart(requests: SizeRequests, edge: AsciiEdge): void {
  const docks = [edge.path[0]!.y, edge.path[edge.path.length - 1]!.y] as const
  const needed = neededDistance(edge)
  const apart = () => drawnAt(requests, 'y', docks[1]) - drawnAt(requests, 'y', docks[0])
  for (let step = 0; step < needed && apart() < needed; step++) {
    for (const line of docks) requests.request('y', line, requests.size('y', line) + 1, 'dock-lane')
  }
}

/**
 * The label below a horizontal loop starts at its first piece and may be
 * wider than the box. Widen the column after the box until the label and a
 * blank after it end before the column after that, and until every foreign
 * line that runs down through the rows of the label stands a blank right of
 * the label.
 */
function requestRoomRightOfBox(graph: AsciiGraph, requests: SizeRequests, edge: AsciiEdge): void {
  const after = edge.from.gridCoord!.x + graph.block.last + 1
  const start = drawnAt(requests, 'x', edge.path[1]!.x)
  const labelEnd = start + maxLineWidth(edge.text)
  const widen = (by: number) => requests.request('x', after, requests.size('x', after) + by, 'label')
  const shortfall = labelEnd + 1 - columnsEnd(requests, after)
  if (shortfall > 0) widen(shortfall)
  const lines = foreignLinesBelow(graph, edge).filter(column => column >= after)
  const blocked = () => lines.some(column => { const x = drawnAt(requests, 'x', column); return x >= start && x <= labelEnd + 1 })
  for (let step = 0; step <= labelEnd && blocked(); step++) widen(1)
}

/**
 * A foreign line in a column inside the box cannot be moved away without
 * widening the box. The label then breaks at its blanks to end a blank
 * before that line, and its rows are asked for again. A word longer than
 * the room stays whole.
 */
function wrapBeforeFixedLine(graph: AsciiGraph, requests: SizeRequests, edge: AsciiEdge): void {
  const after = edge.from.gridCoord!.x + graph.block.last + 1
  const start = drawnAt(requests, 'x', edge.path[1]!.x)
  const fixed = foreignLinesBelow(graph, edge).filter(column => column < after).map(column => drawnAt(requests, 'x', column))
  const next = Math.min(...fixed.filter(x => x >= start))
  const width = next - start - 1
  if (!Number.isFinite(next) || maxLineWidth(edge.text) <= width || width < 1) return
  edge.text = wrapLabel(edge.text, width)
}

/** Where the columns up to and including `column` end, in characters. */
function columnsEnd(requests: SizeRequests, column: number): number {
  let end = 0
  for (let c = 0; c <= column; c++) end += requests.view().columnWidth.get(c) ?? 0
  return end
}

/** The columns of the vertical pieces of other edges that run down through the row of the piece of the loop and below it. */
function foreignLinesBelow(graph: AsciiGraph, loop: AsciiEdge): number[] {
  const row = loop.path[1]!.y
  const columns: number[] = []
  for (const other of graph.edges) {
    if (other === loop) continue
    for (let i = 1; i < other.path.length; i++) {
      const [p, q] = [other.path[i - 1]!, other.path[i]!]
      if (p.x === q.x && Math.min(p.y, q.y) <= row && Math.max(p.y, q.y) > row) columns.push(p.x)
    }
  }
  return columns
}

/** Where the grid line is drawn, in characters. */
function drawnAt(requests: SizeRequests, axis: SizeAxis, line: number): number {
  return gridToDrawingCoord(requests.view(), axis === 'x' ? { x: line, y: 0 } : { x: 0, y: line })[axis]
}
