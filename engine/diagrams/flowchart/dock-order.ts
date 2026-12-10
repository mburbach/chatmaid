// ============================================================================
// ASCII renderer — order of the docks on a side
//
// The edges of a side take its docks one after the other, the first one the
// middle. A later edge may then have to cross the line of an earlier one
// right in front of the box, where other docks would leave all lines clear.
// No fixed order of docks fits every arrangement, so after routing the ends
// of a side whose lines meet are tried on all docks of the side that have
// room already, one after the other, each also routed round the ones
// before; the cheapest way that leaves no two lines of the side meeting is
// kept if the routes get no worse, the lines they cross counted.
// ============================================================================

import type { AsciiEdge, AsciiGraph, Direction, GridCoord } from './graph-types.js'
import { gridCoordEquals, gridKey } from './graph-types.js'
import { dockOfPath } from './dock-ledger.js'
import { isDockFree, mayShareDock } from './dock-assignment.js'
import { EdgeOccupancy, routeOwner, usesOfPath } from './edge-occupancy.js'
import { endDocks, endKey, sideOfEndCell } from './edge-ends.js'
import { mergePath } from './pathfinder.js'
import { crossingCost, routeScore, searchRoute } from './route-search.js'

/** One end of an edge: the dock and whether it is the start. */
interface DockedEnd {
  edge: AsciiEdge
  key: string
  start: boolean
  dock: GridCoord
}

/** The ends of an edge that a redock may move: not a bundle, not a self edge, not planned, routed. */
function movableEnds(edge: AsciiEdge): DockedEnd[] {
  if (edge.bundle || edge.from === edge.to || edge.fanOut || edge.path.length < 2) return []
  return [
    { edge, key: endKey(edge, true), start: true, dock: dockOfPath(edge.path, true) },
    { edge, key: endKey(edge, false), start: false, dock: dockOfPath(edge.path, false) },
  ]
}

/** The side of the end's node (or frame) that its dock lies on. */
function sideOf(graph: AsciiGraph, end: DockedEnd): Direction | undefined {
  return sideOfEndCell(graph, end.edge, end.start, end.dock)
}

/** The ends of the same side of one node, grouped by that side. */
function endsBySide(graph: AsciiGraph, ends: DockedEnd[]): DockedEnd[][] {
  const groups = new Map<string, DockedEnd[]>()
  for (const end of ends) {
    const side = sideOf(graph, end)
    if (!side) continue
    const key = `${end.key}|${side.x},${side.y}`
    groups.set(key, [...(groups.get(key) ?? []), end])
  }
  return [...groups.values()].filter(group => group.length > 1)
}

/** How a path runs through each of its cells, corners and ends included: along x, along y, or both (a corner). */
function usesByCell(path: GridCoord[]): Map<string, { horizontal: boolean; vertical: boolean }> {
  return new Map(usesOfPath(path).map(use => [gridKey(use.cell), use]))
}

/**
 * Whether two routes of the edges get in each other's way: any shared cell,
 * except for edges of one owner (see routeOwner) in one line style, which
 * share their trunk and only get in each other's way where they cross at a right angle.
 */
function meet(a: AsciiEdge, pathA: GridCoord[], b: AsciiEdge, pathB: GridCoord[]): boolean {
  const usesB = usesByCell(pathB)
  const sameTrunk = routeOwner(a, pathA[0]) === routeOwner(b, pathB[0]) && a.style === b.style
  return [...usesByCell(pathA)].some(([cell, useA]) => {
    const useB = usesB.get(cell)
    if (!useB) return false
    return !sameTrunk || (useA.horizontal !== useA.vertical && useB.horizontal !== useB.vertical && useA.horizontal !== useB.horizontal)
  })
}

/** The routes of all edges but the given ones, as the occupancy for their new routes. */
function occupancyWithout(graph: AsciiGraph, left: AsciiEdge[]): EdgeOccupancy {
  const occupancy = new EdgeOccupancy(graph.fineLines)
  for (const edge of graph.edges) {
    if (!left.includes(edge) && edge.path.length > 0) occupancy.record(routeOwner(edge, edge.path[0]), edge.path)
  }
  return occupancy
}

/** A copy of the occupancy with the route of the edge added. */
function occupancyPlus(occupancy: EdgeOccupancy, edge: AsciiEdge, path: GridCoord[]): EdgeOccupancy {
  const extended = occupancy.copy()
  extended.record(routeOwner(edge, path[0]), path)
  return extended
}

/** The occupancy without the edges, with the given routes of their first ones. */
function occupancyWith(graph: AsciiGraph, edges: AsciiEdge[], paths: GridCoord[][]): EdgeOccupancy {
  return paths.reduce((occupancy, path, i) => occupancyPlus(occupancy, edges[i]!, path), occupancyWithout(graph, edges))
}

/**
 * The cost of a route of one edge of a group: its score among the edges
 * outside the group (`outside`), and the lines it crosses among those and
 * the routes of the group before it (`before`), so a crossing within the group counts once.
 */
function costInGroup(graph: AsciiGraph, edge: AsciiEdge, outside: EdgeOccupancy, before: EdgeOccupancy, path: GridCoord[]): number {
  return routeScore(graph, edge, outside, path) + crossingCost(edge, before, path)
}

/** The cost of the routes of the edges, taken one after the other (see costInGroup). */
function costInTurn(graph: AsciiGraph, edges: AsciiEdge[], paths: GridCoord[][]): number {
  const outside = occupancyWithout(graph, edges)
  return paths.reduce((sum, path, i) => sum + costInGroup(graph, edges[i]!, outside, occupancyWith(graph, edges, paths.slice(0, i)), path), 0)
}

/** A route of an end to one of the docks. */
interface DockRoute {
  dock: GridCoord
  path: GridCoord[]
}

/** The routes of the end to each dock it can reach, its other end staying where `path` has it. */
function routesTo(graph: AsciiGraph, occupancy: EdgeOccupancy, end: DockedEnd, docks: GridCoord[], path: GridCoord[]): DockRoute[] {
  const other = dockOfPath(path, !end.start)
  return docks.flatMap(dock => {
    const [from, to] = end.start ? [dock, other] : [other, dock]
    const found = searchRoute(graph, end.edge, occupancy, [from], [to])
    if (!found) return []
    return [{ dock, path: mergePath(found) }]
  })
}

/** Whether the routes of the two ends may stand together: on one dock they may share, else they must not meet. */
function standTogether(a: { end: DockedEnd; route: DockRoute }, b: { end: DockedEnd; route: DockRoute }): boolean {
  if (!gridCoordEquals(a.route.dock, b.route.dock)) return !meet(a.end.edge, a.route.path, b.end.edge, b.route.path)
  return mayShareDock({ edge: a.end.edge, leaving: a.end.start }, { edge: b.end.edge, leaving: b.end.start })
}

/**
 * The clusters of ends that do not stand together on their current docks:
 * ends that clash with one another, directly or through a third. Ends that
 * clash with none stay where they are.
 */
function clashingClusters(group: DockedEnd[]): DockedEnd[][] {
  const now = group.map(end => ({ end, route: { dock: end.dock, path: end.edge.path } }))
  const clusters: DockedEnd[][] = []
  for (const [i, a] of now.entries()) {
    const touching = now.filter((b, j) => j !== i && !standTogether(a, b)).map(b => b.end)
    if (touching.length === 0) continue
    const merged = clusters.filter(cluster => cluster.some(end => end === a.end || touching.includes(end)))
    const rest = clusters.filter(cluster => !merged.includes(cluster))
    clusters.length = 0
    clusters.push(...rest, [...new Set([...merged.flat(), a.end, ...touching])])
  }
  return clusters
}

/** An end on the route it takes. */
interface Placed {
  end: DockedEnd
  route: DockRoute
}

/** The routes with the same path once. */
function distinct(routes: DockRoute[]): DockRoute[] {
  return routes.filter((route, i) => routes.findIndex(other => gridKeys(other.path) === gridKeys(route.path)) === i)
}

function gridKeys(path: GridCoord[]): string {
  return path.map(gridKey).join(' ')
}

/**
 * The cheapest choice of one route per end of the group, costing at most
 * `limit`, where all stand together and with the ends that stay, or
 * undefined if there is none. The ends choose one after the other, each
 * from its routes among the edges outside the group and its routes round the
 * routes chosen before.
 */
function cheapestClearChoice(
  graph: AsciiGraph, group: DockedEnd[], docks: GridCoord[], old: GridCoord[][], staying: Placed[], limit: number,
): DockRoute[] | undefined {
  const edges = group.map(end => end.edge)
  const outside = occupancyWithout(graph, edges)
  const alone = group.map((end, i) => routesTo(graph, outside, end, docks, old[i]!))
  let best: { routes: DockRoute[]; cost: number } | undefined
  const extend = (chosen: DockRoute[], before: EdgeOccupancy, cost: number): void => {
    if (best ? cost >= best.cost : cost > limit) return
    if (chosen.length === group.length) {
      best = { routes: chosen, cost }
      return
    }
    const i = chosen.length
    const end = group[i]!
    const others = [...staying, ...chosen.map((route, j) => ({ end: group[j]!, route }))]
    // With no route chosen yet, `before` is `outside`: the search would give the routes of `alone` again
    const round = chosen.length === 0 ? [] : routesTo(graph, before, end, docks, old[i]!)
    for (const route of distinct([...alone[i]!, ...round])) {
      if (others.every(other => standTogether(other, { end, route }))) extend([...chosen, route], occupancyPlus(before, end.edge, route.path), cost + costInGroup(graph, end.edge, outside, before, route.path))
    }
  }
  extend([], outside, 0)
  return best?.routes
}

/**
 * The docks of the side that all the ends may take: the ledger is asked
 * while they have let go of theirs. A dock that would make the box grow is left out.
 */
function docksFreeForAll(graph: AsciiGraph, group: DockedEnd[]): GridCoord[] {
  const [first] = group
  const side = sideOf(graph, first!)!
  return endDocks(graph, first!.edge, first!.start, side)
    .filter(cell => graph.fineLines.hasRoomAt(cell) && group.every(end => isDockFree(graph, end.edge, cell, end.start)))
}

/**
 * Move the ends of one side to other docks of it where their lines no longer
 * meet, neither each other's nor those of the ends that stay, if that costs
 * no more. The ledger holds the old routes again if no such choice exists.
 */
function redock(graph: AsciiGraph, group: DockedEnd[], staying: DockedEnd[]): void {
  const edges = group.map(end => end.edge)
  const old = edges.map(edge => edge.path)
  const before = costInTurn(graph, edges, old)
  for (const edge of edges) graph.docks.setPath(edge, [])
  const docks = docksFreeForAll(graph, group)
  const stay = staying.map(end => ({ end, route: { dock: end.dock, path: end.edge.path } }))
  const choice = cheapestClearChoice(graph, group, docks, old, stay, before)
  edges.forEach((edge, i) => graph.docks.setPath(edge, choice ? choice[i]!.path : old[i]!))
  if (choice) for (const route of choice) graph.fineLines.useLinesOf(route.path)
}

/** Move the docks of the ends of a side wherever their lines meet needlessly. */
export function uncrossSideDocks(graph: AsciiGraph): void {
  for (const group of endsBySide(graph, graph.edges.flatMap(movableEnds))) {
    // The routes change as clusters are redocked: look at the current docks
    const current = () => group.map(end => ({ ...end, dock: graph.docks.dockOf(end.edge, end.start) }))
    for (const cluster of clashingClusters(current())) {
      const edges = new Set(cluster.map(end => end.edge))
      redock(graph, cluster, current().filter(end => !edges.has(end.edge)))
    }
  }
}
