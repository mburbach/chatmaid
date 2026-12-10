// ============================================================================
// ASCII renderer — an edge that comes back into a bar from below
//
// A line from a state below a join (or fork) without branches below it does
// not go round the bar: it runs straight up into its underside and ends there
// with its arrow, inside the width of the bar:
//
//   ━━━━━━━━━━━━━━━
//     │    ▲
//     ▼    │
//   ╭───╮  │
//   │ C ├──┘
//
// The router docks such an edge on the side of the state and on the leaving
// side of the bar (see entersBarFromBehind). Its route turns up at the first
// corner; here it is cut off after that straight stretch and ends on the
// line of the bar's entry, which fork-bars.ts then draws as the arrow right
// under the bar.
// ============================================================================

import type { DrawingCoord } from '../../core/types.js'
import type { AsciiEdge, AsciiGraph, AsciiNode, GridCoord } from './graph-types.js'
import { Up, Left } from './graph-types.js'
import { setRole } from '../../core/canvas.js'
import { endMarkChar, type DrawnEnd } from './draw-arrowheads.js'
import { gridToDrawingCoord } from './grid-coords.js'
import { LINE_CHARS } from './draw-lines.js'
import { barLine } from './bar-spans.js'
import { entersBarFromBehind, isAgainstFlow, isBarEnd } from './edge-ends.js'
import { mergePath } from './pathfinder.js'

/**
 * The route of an edge that enters a bar from below: cut after its first
 * stretch along the flow and ended on the grid line right behind the bar.
 * Undefined if it has no such stretch, or if that way up is not free: a line
 * of another edge lies on one of its cells.
 */
function undersideRoute(graph: AsciiGraph, edge: AsciiEdge): GridCoord[] | undefined {
  const along = graph.config.graphDirection === 'LR' ? 'x' : 'y'
  const turn = edge.path.findIndex((point, i) => i > 0 && point[along] !== edge.path[i - 1]![along])
  if (edge.path.length < 3 || turn < 0) return undefined
  const last = { ...edge.path[turn]!, [along]: barLine(graph, edge.to) + 1 } as GridCoord
  const route = mergePath([...edge.path.slice(0, turn), last])
  const foreign = new Set(graph.edges.filter(other => other !== edge && !movesToBarEnd(graph, other)).flatMap(other => cellsOf(other.path)))
  return cellsOf(route).some(cell => foreign.has(cell)) ? undefined : route
}

/** Whether the route of the edge is laid on the line of a bar later (see bar-ends.ts): it does not stay where the router put it. */
function movesToBarEnd(graph: AsciiGraph, edge: AsciiEdge): boolean {
  return (isBarEnd(edge, true) || isBarEnd(edge, false)) && isAgainstFlow(graph, edge) && !entersBarFromBehind(graph, edge)
}

/** The cells a route runs over, as keys. */
function cellsOf(path: GridCoord[]): string[] {
  const cells: string[] = []
  for (let i = 0; i < path.length; i++) {
    const from = path[i - 1] ?? path[i]!
    const dx = Math.sign(path[i]!.x - from.x)
    const dy = Math.sign(path[i]!.y - from.y)
    for (let cell = { ...from }; ; cell = { x: cell.x + dx, y: cell.y + dy }) {
      cells.push(`${cell.x},${cell.y}`)
      if (cell.x === path[i]!.x && cell.y === path[i]!.y) break
    }
  }
  return cells
}

/**
 * Called when an edge has been routed: if it is to enter its bar from below
 * but cannot, it is marked to go to the end of the bar like any other edge
 * against the flow. Returns whether it has to be routed again.
 */
export function refuseBlockedUnderside(graph: AsciiGraph, edge: AsciiEdge): boolean {
  if (!entersBarFromBehind(graph, edge) || undersideRoute(graph, edge)) return false
  edge.noUnderside = true
  return true
}

/** Cut the routes of the edges that enter a bar from below (see undersideRoute). */
export function reachBarUndersides(graph: AsciiGraph): void {
  for (const edge of graph.edges) {
    if (entersBarFromBehind(graph, edge)) edge.path = undersideRoute(graph, edge) ?? edge.path
  }
}

/** The edges that enter the bar of the node from below. */
export function undersidesOf(graph: AsciiGraph, node: AsciiNode): AsciiEdge[] {
  return graph.edges.filter(edge => edge.to === node && entersBarFromBehind(graph, edge))
}

/** The column (row in LR) the edge enters the bar in. */
export function undersideAcross(graph: AsciiGraph, edge: AsciiEdge): number {
  const across = graph.config.graphDirection === 'LR' ? 'y' : 'x'
  return gridToDrawingCoord(graph, edge.path.at(-1)!)[across]
}

/**
 * Draw the arrow of an edge right behind the bar (`row`), where its line from
 * the state ends: the cells between the bar and the end of the route become
 * line, and the cell at the end of the route as well.
 */
export function drawUndersideEnd(graph: AsciiGraph, edge: AsciiEdge, row: number): void {
  const lr = graph.config.graphDirection === 'LR'
  const across = undersideAcross(graph, edge)
  const at = (along: number): DrawingCoord => (lr ? { x: along, y: across } : { x: across, y: along })
  const chars = LINE_CHARS[edge.style][lr ? 'h' : 'v']
  const line = graph.config.useAscii ? chars.ascii : chars.unicode
  const limit = (lr ? graph.canvas.length : graph.canvas[0]?.length ?? 0) - 1
  let end = row + 1
  while (end < limit && blank(graph, at(end))) end++
  for (let along = row + 2; along <= end; along++) write(graph, at(along), line, 'line')
  const mark = edge.endEnd === 'none' ? line : endMarkChar(lr ? Left : Up, edge.endEnd as DrawnEnd, graph.config.useAscii)
  write(graph, at(row + 1), mark, edge.endEnd === 'none' ? 'line' : 'arrow')
}

function blank(graph: AsciiGraph, p: DrawingCoord): boolean {
  return (graph.canvas[p.x]?.[p.y] ?? ' ') === ' '
}

function write(graph: AsciiGraph, p: DrawingCoord, char: string, role: 'line' | 'arrow'): void {
  graph.canvas[p.x]![p.y] = char
  setRole(graph.roleCanvas, p.x, p.y, role)
}
