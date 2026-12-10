// ============================================================================
// ASCII renderer — searching a route between docks
//
// The A* search (see pathfinder.ts) between the docks of two nodes, and the
// score that compares finished routes: their length, the foreign cells they
// touch (see edge-occupancy.ts) and the docks they take from other edges
// (see dock-assignment.ts). When a side offers several docks, each pair of
// docks is searched on its own, so the docks can be told apart by the lines
// they cross: an edge takes the dock beside the middle where its line does
// not cross the lines of its neighbours.
// ============================================================================

import type { AsciiEdge, AsciiGraph, AsciiSubgraph, GridCoord } from './graph-types.js'
import { gridKey } from './graph-types.js'
import { combineCosts, getPath, mergePath, type CellTest } from './pathfinder.js'
import { frameStepCost, framePenalty } from './frame-cost.js'
import { routeOwner, usesOfPath, type EdgeOccupancy } from './edge-occupancy.js'
import { dockConflicts } from './dock-assignment.js'
import { railStepCost } from './fan-out-rails.js'
import { barRouteCost, barStepCost } from './bar-spans.js'

/** Price of an end on a dock the edge may not take. */
const DOCK_CONFLICT_COST = 25

/** Price of crossing a foreign line, when docks of one side are compared: a crossing is worth two cells of detour. */
const CROSSING_COST = 2

/**
 * The cheapest path from one of the start docks to one of the goal docks, as
 * found by A* (not merged). Docks beside the middle lie on fine lines; the
 * search opens them.
 */
export function searchRoute(
  graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, starts: GridCoord[], goals: GridCoord[],
  options: SearchOptions = {},
): GridCoord[] | null {
  const lines = graph.fineLines.withOpen([...starts, ...goals])
  const owners = starts.map(start => routeOwner(edge, start))
  const cost = combineCosts(occupancy.stepCost(owners, goals, options.crossingPrice), frameStepCost(graph.frames, starts, goals, boxCells(graph)), railStepCost(graph, edge), barStepCost(graph, edge))
  return getPath(graph.grid, starts, goals, cost, lines, graph.frames, enteringClosedFrame(graph, edge), options.maxExpansions)
}

/**
 * How a search differs from the plain one: `crossingPrice` is charged for each
 * crossing of a foreign line (free by default, see EdgeOccupancy.stepCost),
 * `maxExpansions` caps the search (see getPath).
 */
export interface SearchOptions {
  crossingPrice?: number
  maxExpansions?: number
}

/**
 * Whether a cell is taken in the grid: by a box, or kept free for a note beside
 * its state. This is the content of the frames (see frame-cost.ts).
 */
export function boxCells(graph: AsciiGraph): CellTest {
  return cell => graph.grid.has(gridKey(cell))
}

/**
 * The cells a route of the edge may not enter: the inside of the frames it
 * ends at. It docks on their border; a way through them would run over the
 * boxes and lines inside.
 */
function enteringClosedFrame(graph: AsciiGraph, edge: AsciiEdge): CellTest | undefined {
  const closed = [edge.fromFrame, edge.toFrame].filter((frame): frame is AsciiSubgraph => frame !== undefined)
  return closed.length === 0 ? undefined : cell => closed.some(frame => graph.frames.isInside(frame, cell))
}

/**
 * The cheapest path between any of the docks, found in two steps: one search
 * over all of them picks the pair, a second one between that pair alone
 * gives the route. The first search opens the fine lines of every dock it is
 * given, so its route may run on the line of a dock it did not take; that
 * line would then get room for nothing (see grid-dock-sizes.ts).
 */
export function searchAmongDocks(
  graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, starts: GridCoord[], goals: GridCoord[],
  options: SearchOptions = {},
): GridCoord[] | null {
  const found = searchRoute(graph, edge, occupancy, starts, goals, options)
  if (!found || found.length < 2 || (starts.length === 1 && goals.length === 1)) return found
  return searchRoute(graph, edge, occupancy, [found[0]!], [found[found.length - 1]!], options)
}

/**
 * Length of a path in main lines (see fine-lines.ts), its own fine lines open. Waypoints may be far apart.
 * `lines` are the fine lines already opened for the path, if the caller has them.
 */
export function pathLength(graph: AsciiGraph, path: GridCoord[], lines = graph.fineLines.withOpen(path)): number {
  return path.slice(1).reduce((sum, p, i) => sum + lines.distance(path[i]!, p), 0)
}

/** Length, foreign cells, frame borders, taken docks and the room of bars of a path of the edge. Lower is better. */
export function routeScore(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, path: GridCoord[]): number {
  const lines = graph.fineLines.withOpen(path)
  const foreign = occupancy.penalty(routeOwner(edge, path[0]), path, lines) + framePenalty(graph.frames, path, lines, boxCells(graph))
  return pathLength(graph, path, lines) + foreign + DOCK_CONFLICT_COST * dockConflicts(graph, edge, path) + barRouteCost(graph, edge, path)
}

/** The price of the foreign lines the path of the edge crosses. */
export function crossingCost(edge: AsciiEdge, occupancy: EdgeOccupancy, path: GridCoord[]): number {
  return CROSSING_COST * occupancy.crossings(routeOwner(edge, path[0]), path)
}

/**
 * The route between the docks of one side of each node. With one dock on
 * each side this is a single search. Otherwise every pair of docks is
 * searched, and the cheapest route wins, crossings of foreign lines counted.
 * Returns the merged path (see mergePath).
 */
export function searchBetweenSides(
  graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, starts: GridCoord[], goals: GridCoord[],
): GridCoord[] | null {
  if (starts.length === 1 && goals.length === 1) {
    const found = searchRoute(graph, edge, occupancy, starts, goals)
    return found && withoutStep(graph, edge, occupancy, mergePath(found))
  }
  let best: { path: GridCoord[]; cost: number } | null = null
  for (const start of starts) {
    for (const goal of goals) {
      const found = searchRoute(graph, edge, occupancy, [start], [goal])
      if (!found) continue
      const path = mergePath(found)
      const cost = routeScore(graph, edge, occupancy, path) + crossingCost(edge, occupancy, path)
      if (!best || cost < best.cost) best = { path, cost }
    }
  }
  return best?.path ?? null
}

/**
 * A labelled route shaped like a step (out of its dock, a turn, a turn back to
 * its first direction, a last turn into the goal) as a route with one corner,
 * if that runs in the open and costs no more, crossings of foreign lines
 * counted. Both are equally long, and which one the search finds depends on
 * the order it visits the cells in: the lines
 * of a frame beside the way add cells and tip the balance. On a step the label
 * would stand on the line after the jog instead of beside its box.
 */
function withoutStep(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, path: GridCoord[]): GridCoord[] {
  const corner = edge.text.length > 0 ? oneCornerForStep(path) : null
  if (!corner || !runsInTheOpen(graph, corner)) return path
  const price = (route: GridCoord[]) => routeScore(graph, edge, occupancy, route) + crossingCost(edge, occupancy, route)
  return price(corner) <= price(path) ? corner : path
}

/** The merged path of a step (see withoutStep) with its middle cut away: start, corner, goal. Null for any other path. */
function oneCornerForStep(path: GridCoord[]): GridCoord[] | null {
  if (path.length !== 5) return null
  const [start, , , lastCorner, goal] = path as [GridCoord, GridCoord, GridCoord, GridCoord, GridCoord]
  const [out, jog, back, into] = path.slice(1).map((p, i) => heading(path[i]!, p)) as [GridCoord, GridCoord, GridCoord, GridCoord]
  const isStep = (out.x === 0) !== (jog.x === 0) && sameHeading(out, back) && sameHeading(jog, into)
  if (!isStep) return null
  const corner = out.x === 0 ? { x: start.x, y: lastCorner.y } : { x: lastCorner.x, y: start.y }
  return [start, corner, goal]
}

const heading = (from: GridCoord, to: GridCoord): GridCoord => ({ x: Math.sign(to.x - from.x), y: Math.sign(to.y - from.y) })
const sameHeading = (a: GridCoord, b: GridCoord) => a.x === b.x && a.y === b.y

/**
 * Whether the cells between the ends of the path are free and off every frame:
 * no box, no border and no padding line. Across and inside frames their prices
 * set the way (see frame-cost.ts), and it stays as the search found it.
 */
function runsInTheOpen(graph: AsciiGraph, path: GridCoord[]): boolean {
  const { grid, frames } = graph
  return usesOfPath(path).slice(1, -1)
    .every(({ cell }) => !grid.has(gridKey(cell)) && frames.borderCells(cell).length === 0 && frames.padCells(cell).length === 0)
}
