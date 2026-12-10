// ============================================================================
// ASCII renderer — a second search for routes that cross foreign lines
//
// The first search (see pathfinder.ts) does not price a crossing of a foreign
// line: of several equally long routes it takes the one it meets first, which
// may cross a line another one avoids. A price for crossings in every search
// makes the search visit whole plateaus of equally dear cells (74 to 90 % more
// cells in a measurement), so only a route that does cross gets a second
// search, with a price and a cap on the cells it may expand.
// ============================================================================

import type { AsciiEdge, AsciiGraph, GridCoord } from './graph-types.js'
import { dirEquals, Left, Up, gridCoordEquals } from './graph-types.js'
import { mergePath } from './pathfinder.js'
import { routeOwner, type EdgeOccupancy } from './edge-occupancy.js'
import { allowedDocks } from './edge-redocking.js'
import { sideOfEndCell } from './edge-ends.js'
import { runsAlongFrame } from './frame-cost.js'
import { growthLimiter } from './node-docks.js'
import { routeScore, searchAmongDocks } from './route-search.js'

/**
 * Price of a crossing in the second search, in cells of detour. Measured on 800
 * random diagrams (245 crossings on main): 8 leaves 160, 16 leaves 146 but
 * draws 3 instead of 1 line on a frame border in the layout check. Only a route
 * that crosses gets the second search.
 */
export const RETRY_CROSSING_COST = 8

/**
 * The most cells each of the two searches (see searchAmongDocks) may take from its
 * queue, so one edge costs at most twice this. Without a cap a
 * crossing that cannot be avoided makes it search the whole grid. 500 found
 * the same routes as 2000 and 8000 on 800 random diagrams, and 2000 pushed
 * one diagram of the nested corpus over the time limit of 5 s.
 */
const MAX_RETRY_EXPANSIONS = 500

/** The two ends of a path. */
function endsOf(path: GridCoord[]): GridCoord[] {
  return [path[0]!, path[path.length - 1]!]
}

/** The docks of the second search at one end, and whether it left out docks that would make a box grow. */
interface SearchDocks {
  docks: GridCoord[]
  refused: boolean
}

/**
 * The allowed docks (see allowedDocks) of the second search. A dock on a fine
 * line nobody uses makes the box grow once the room is asked for (see
 * grid-dock-sizes.ts). Such a dock is offered only if the layout is allowed to
 * grow boxes (see LayoutConfig.retryGrowth) and no box then outgrows its limit
 * (see growthLimiter); otherwise it is left out and `refused` tells so. The route's
 * own end `dock` stays, its room is asked for anyway.
 */
function docksWithinGrowth(
  graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, dock: GridCoord, leaving: boolean,
  growthFits: (newDocks: GridCoord[]) => boolean, besideSelfEdges = false,
): SearchDocks {
  const allowed = allowedDocks(graph, edge, occupancy, leaving, besideSelfEdges)
  const growing = (cell: GridCoord) => !gridCoordEquals(cell, dock) && !graph.fineLines.hasRoomAt(cell)
  const mayGrow = graph.config.retryGrowth === true
  const fits = (cell: GridCoord) => mayGrow && growthFits([cell])
  return {
    docks: allowed.filter(cell => !growing(cell) || fits(cell)),
    // Only a layout that may not grow boxes can ask for the one that may
    refused: !mayGrow && allowed.some(growing),
  }
}

/**
 * Whether the dock lies on the side of its node that faces against the flow
 * (top in TD, left in LR). An edge that runs with the flow and leaves there
 * must turn round the box, and it shares that side with the arrows arriving.
 */
function facesAgainstFlow(graph: AsciiGraph, edge: AsciiEdge, dock: GridCoord): boolean {
  const side = sideOfEndCell(graph, edge, true, dock)
  return side !== undefined && dirEquals(side, graph.config.graphDirection === 'LR' ? Left : Up)
}

/**
 * The docks the second search may leave from. With `leavesWithFlow` the side that faces
 * against the flow is left out, and the side of a self edge is offered instead (the self
 * edge is drawn beside the new line): no price can say how bad a way against the flow
 * is, and without a way at the side the crossing stays.
 */
function startDocks(
  graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, dock: GridCoord, growthFits: (newDocks: GridCoord[]) => boolean,
  leavesWithFlow: boolean,
): SearchDocks {
  const all = docksWithinGrowth(graph, edge, occupancy, dock, true, growthFits, leavesWithFlow)
  return leavesWithFlow ? { ...all, docks: all.docks.filter(cell => !facesAgainstFlow(graph, edge, cell)) } : all
}

/** The number of foreign lines the path crosses at a right angle. */
function foreignCrossings(edge: AsciiEdge, occupancy: EdgeOccupancy, path: GridCoord[]): number {
  return occupancy.crossings(routeOwner(edge, path[0]), path)
}

/** Length, foreign cells and docks of the path, each crossing counted at RETRY_CROSSING_COST. */
function priceWithCrossings(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, path: GridCoord[]): number {
  return routeScore(graph, edge, occupancy, path) + RETRY_CROSSING_COST * foreignCrossings(edge, occupancy, path)
}

/**
 * A route between the allowed docks of both nodes (see betterDocking) with fewer crossings of foreign
 * lines, or undefined if the route crosses none, the second search finds none
 * within its cap, or the one it finds is not cheaper. A crossing is worth
 * RETRY_CROSSING_COST cells of detour, so the new route is taken only if its price
 * with crossings (see priceWithCrossings) is lower, so a crossing is never
 * traded for a detour of more than that, a foreign cell or a taken dock.
 * A route that looks like a line on a frame border, or that makes a box outgrow
 * its limit, is never taken. With `leavesWithFlow` the route may not start on the
 * side of its node that faces against the flow (see facesAgainstFlow).
 */
export function routeWithFewerCrossings(
  graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, options: { leavesWithFlow?: boolean } = {},
): GridCoord[] | undefined {
  const current = edge.path
  const crossings = foreignCrossings(edge, occupancy, current)
  if (crossings === 0) return undefined
  // Without growth no dock is offered that makes a box grow, so nothing needs to be measured
  const growthFits = graph.config.retryGrowth ? growthLimiter(graph, endsOf(current)) : () => false
  const starts = startDocks(graph, edge, occupancy, current[0]!, growthFits, options.leavesWithFlow === true)
  const goals = docksWithinGrowth(graph, edge, occupancy, current[current.length - 1]!, false, growthFits)
  const found = searchAmongDocks(graph, edge, occupancy, starts.docks, goals.docks, {
    crossingPrice: RETRY_CROSSING_COST, maxExpansions: MAX_RETRY_EXPANSIONS,
  })
  const path = found ? betterRoute(graph, edge, occupancy, mergePath(found), crossings, growthFits) : undefined
  if (!path && (starts.refused || goals.refused)) graph.refusedGrowth = true
  return path
}

/** The path if it has fewer crossings at a lower price, stays within the growth limits and is no line on a frame border. */
function betterRoute(
  graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, path: GridCoord[], crossings: number,
  growthFits: (newDocks: GridCoord[]) => boolean,
): GridCoord[] | undefined {
  // Both ends together may outgrow a box although each dock alone did not
  if (graph.config.retryGrowth && !growthFits(endsOf(path))) return undefined
  // Saved crossings may not outweigh a line on a border: it cannot be told from the frame
  if (runsAlongFrame(graph.frames, path, graph.fineLines.withOpen(path))) return undefined
  const better = foreignCrossings(edge, occupancy, path) < crossings
    && priceWithCrossings(graph, edge, occupancy, path) < priceWithCrossings(graph, edge, occupancy, edge.path)
  return better ? path : undefined
}

/**
 * Whether a picture that saves `saved` crossings by growing `wider` columns and `taller` rows
 * is worth it: every saved crossing may cost RETRY_CROSSING_COST characters of size, as it
 * may cost cells of detour in the second search. A picture that gets smaller counts as no growth.
 */
export function growthPaysOff(saved: number, wider: number, taller: number): boolean {
  return saved > 0 && Math.max(0, wider) + Math.max(0, taller) <= RETRY_CROSSING_COST * saved
}
