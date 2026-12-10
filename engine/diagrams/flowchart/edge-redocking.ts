// ============================================================================
// ASCII renderer — moving an edge to other docks
//
// An edge whose route touches a foreign line or ends on a dock another edge
// holds (see edge-occupancy.ts, dock-assignment.ts) looks for a better pair
// of docks on all sides of its two nodes. A clean route between free middle
// docks wins at once, so a picture without such conflicts stays as it was.
// Otherwise the cheapest of three searches wins: between free middle docks,
// between all free docks, and between all free docks including those on the
// sides of self edges.
// ============================================================================

import type { AsciiEdge, AsciiGraph, GridCoord } from './graph-types.js'
import { dirEquals } from './graph-types.js'
import { allFreeDocksOfSide } from './dock-assignment.js'
import { routeOwner, type EdgeOccupancy } from './edge-occupancy.js'
import { endFrame, isMiddleEndDock, sideOfEndCell } from './edge-ends.js'
import { SIDES } from './node-docks.js'
import { mergePath } from './pathfinder.js'
import { pathLength, routeScore, searchAmongDocks, searchBetweenSides } from './route-search.js'
import { selfLoopSides } from './self-loops.js'

/**
 * The docks of a node an edge may use: free for the edge, not on a foreign
 * line, and not on a side of a self edge (unless `besideSelfEdges`).
 * `leaving` tells start (true) from end.
 */
export function allowedDocks(
  graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, leaving: boolean, besideSelfEdges: boolean,
): GridCoord[] {
  const node = leaving ? edge.from : edge.to
  // A frame end has no self edges: the node is only its proxy
  const reserved = besideSelfEdges || endFrame(edge, leaving) ? [] : selfLoopSides(graph, node)
  return SIDES
    .filter(side => !reserved.some(r => dirEquals(r, side)))
    .flatMap(side => allFreeDocksOfSide(graph, edge, side, leaving))
    .filter(cell => !occupancy.isForeign(routeOwner(edge, leaving ? cell : undefined), cell))
}

/**
 * A route for the edge that scores better than its own (see routeScore), or
 * undefined. One search from all allowed docks of the source to all allowed
 * docks of the target finds the cheapest way, so each edge keeps its own
 * arrow where a free side exists.
 */
export function betterDocking(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy): GridCoord[] | undefined {
  const starts = allowedDocks(graph, edge, occupancy, true, false)
  const goals = allowedDocks(graph, edge, occupancy, false, false)
  const middles = (docks: GridCoord[], leaving: boolean) => docks.filter(dock => isMiddleEndDock(graph, edge, leaving, dock))
  const viaMiddles = redockBetween(graph, edge, occupancy, middles(starts, true), middles(goals, false))
  if (viaMiddles && routeScore(graph, edge, occupancy, viaMiddles) === pathLength(graph, viaMiddles)) return viaMiddles

  const besideSelfEdges = () => redockBetween(graph, edge, occupancy,
    allowedDocks(graph, edge, occupancy, true, true), allowedDocks(graph, edge, occupancy, false, true))
  const found = [viaMiddles, redockBetween(graph, edge, occupancy, starts, goals), besideSelfEdges()]
  return cheapest(graph, edge, occupancy, found.filter(path => path !== undefined))
}

/**
 * A clean route between free middle docks (no foreign cell, no taken dock)
 * that is shorter than the edge's route beside the middle of a side, or
 * undefined. A side by side dock is the first choice, but not at the price
 * of a detour around the boxes. It must be `ratio` times shorter than the edge's route.
 */
export function shorterViaMiddles(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, ratio: number): GridCoord[] | undefined {
  const middles = (leaving: boolean) =>
    allowedDocks(graph, edge, occupancy, leaving, false).filter(dock => isMiddleEndDock(graph, edge, leaving, dock))
  const starts = middles(true)
  const goals = middles(false)
  if (starts.length === 0 || goals.length === 0) return undefined
  const found = searchAmongDocks(graph, edge, occupancy, starts, goals)
  if (!found || found.length < 2) return undefined
  const path = mergePath(found)
  const clean = routeScore(graph, edge, occupancy, path) === pathLength(graph, path)
  return clean && ratio * pathLength(graph, path) < pathLength(graph, edge.path) ? path : undefined
}

/** The route with the lowest score, the first of equal ones. */
function cheapest(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, paths: GridCoord[][]): GridCoord[] | undefined {
  const scored = paths.map(path => ({ path, score: routeScore(graph, edge, occupancy, path) }))
  return scored.reduce<typeof scored[number] | undefined>((best, s) => !best || s.score < best.score ? s : best, undefined)?.path
}

/** The cheapest route between the docks if it scores better than the edge's route, else undefined. */
function redockBetween(
  graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, starts: GridCoord[], goals: GridCoord[],
): GridCoord[] | undefined {
  if (starts.length === 0 || goals.length === 0) return undefined
  const found = searchAmongDocks(graph, edge, occupancy, starts, goals)
  if (!found || found.length < 2) return undefined

  const path = dockOnBestSlots(graph, edge, occupancy, mergePath(found), starts, goals)
  const score = (p: GridCoord[]) => routeScore(graph, edge, occupancy, p)
  return score(path) < score(edge.path) ? path : undefined
}

/**
 * The route found docks on one side of each node. If those sides offer more
 * allowed docks, compare them pair by pair (see searchBetweenSides).
 */
function dockOnBestSlots(
  graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, path: GridCoord[], starts: GridCoord[], goals: GridCoord[],
): GridCoord[] {
  const sameSide = (docks: GridCoord[], leaving: boolean, cell: GridCoord) => {
    const side = sideOfEndCell(graph, edge, leaving, cell)!
    return docks.filter(dock => dirEquals(sideOfEndCell(graph, edge, leaving, dock)!, side))
  }
  const sideStarts = sameSide(starts, true, path[0]!)
  const sideGoals = sameSide(goals, false, path[path.length - 1]!)
  if (sideStarts.length === 1 && sideGoals.length === 1) return path
  return searchBetweenSides(graph, edge, occupancy, sideStarts, sideGoals) ?? path
}
