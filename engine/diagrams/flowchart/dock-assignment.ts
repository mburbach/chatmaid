// ============================================================================
// ASCII renderer — which docks an edge may take
//
// Every end of an edge needs a dock of its own, so that each arrowhead,
// cross, circle and start stays visible and is fed by one source. Edges may
// share a dock only if they form one bundle, or enter or leave the same fork or
// join bar (see fork-bars.ts), or if they leave the same source
// without a start mark towards different targets (a fan-out, whose lines
// split behind the dock) in the same line style: lines of different styles
// would run into each other at the dock. Two edges between the same nodes in the same
// direction share no dock: they run side by side.
//
// A side hands out its middle dock first, then the docks beside it, pair by
// pair (see node-docks.ts). The block has room for the docks the busiest node
// needs (see dock-demand.ts); an edge whose side is full nevertheless takes
// another side (see edge-routing.ts), it never shares a dock. The one exception is
// an edge that cannot be routed at all: it takes a shared dock of last resort
// and gets a warning (lastResortDock in edge-routing.ts).
// ============================================================================

import type { AsciiEdge, AsciiGraph, Direction, GridCoord } from './graph-types.js'
import { dirEquals, gridCoordEquals } from './graph-types.js'
import { dockOfPath, type DockEnd } from './dock-ledger.js'
import { isEnclosedByLoop } from './self-loops.js'
import { isBarState } from './compact-state.js'
import { endDocks, endFrame, endKey, isMiddleEndDock } from './edge-ends.js'

/** Whether the end is at a fork or join bar, which takes any number of lines on its one dock per side (see fork-bars.ts). The lines against the flow share the dock at its end. */
function atBar({ edge, leaving }: DockEnd): boolean {
  return isBarState(leaving ? edge.from : edge.to) && !endFrame(edge, leaving)
}

/** Whether two edge ends may share one dock. */
export function mayShareDock(a: DockEnd, b: DockEnd): boolean {
  if (a.edge.bundle && a.edge.bundle === b.edge.bundle) return true
  if (atBar(a) && atBar(b) && endKey(a.edge, a.leaving) === endKey(b.edge, b.leaving)) return true
  // A self edge keeps its docks to itself, its line would run into the fan-out
  if (a.edge.from === a.edge.to || b.edge.from === b.edge.to) return false
  const bothPlainStarts = a.leaving && b.leaving && a.edge.startEnd === 'none' && b.edge.startEnd === 'none'
  return bothPlainStarts && a.edge.style === b.edge.style && endKey(a.edge, true) === endKey(b.edge, true) && endKey(a.edge, false) !== endKey(b.edge, false)
}

/** Whether the edge may end on the cell: start (leaving) or arrival. */
export function isDockFree(graph: AsciiGraph, edge: AsciiEdge, cell: GridCoord, leaving: boolean): boolean {
  const own: DockEnd = { edge, leaving }
  if (edge.from !== edge.to && isEnclosedByLoop(graph, leaving ? edge.from : edge.to, cell)) return false
  return graph.docks.holders(endKey(edge, leaving), cell).every(end => end.edge === edge || mayShareDock(end, own))
}

/** How many ends of the path sit on a dock the edge may not take. */
export function dockConflicts(graph: AsciiGraph, edge: AsciiEdge, path: GridCoord[]): number {
  if (path.length === 0) return 0
  return [true, false].filter(leaving => !isDockFree(graph, edge, dockOfPath(path, leaving), leaving)).length
}

/** Whether both ends of the path sit on the middle dock of their side. */
export function onMiddleDocks(graph: AsciiGraph, edge: AsciiEdge, path: GridCoord[]): boolean {
  return path.length > 0 && [true, false].every(leaving => isMiddleEndDock(graph, edge, leaving, dockOfPath(path, leaving)))
}

/** The docks a side hands out before it hands out the ones further out: the middle one and the two beside it. */
const NEAR_DOCKS = 3

/**
 * The docks of the side in stages, each used up before the next is offered:
 * the near docks (all of a frame side), then the rest of a node side pair by pair.
 */
function dockStages(graph: AsciiGraph, edge: AsciiEdge, side: Direction, leaving: boolean): GridCoord[][] {
  const docks = endDocks(graph, edge, leaving, side)
  const near = endFrame(edge, leaving) ? docks.length : NEAR_DOCKS
  const pairs = Array.from({ length: Math.ceil((docks.length - near) / 2) }, (_, i) => docks.slice(near + 2 * i, near + 2 * i + 2))
  return [docks.slice(0, near), ...pairs]
}

/** The free docks of the first stage of the side that has any (see dockStages). Empty if the side is full. */
export function allFreeDocksOfSide(graph: AsciiGraph, edge: AsciiEdge, side: Direction, leaving: boolean): GridCoord[] {
  const free = dockStages(graph, edge, side, leaving).map(stage => stage.filter(cell => isDockFree(graph, edge, cell, leaving)))
  return free.find(stage => stage.length > 0) ?? []
}

/** The dock a planned fan-out edge leaves by, if `side` is the side it was planned for. */
function plannedDock(graph: AsciiGraph, edge: AsciiEdge, side: Direction, leaving: boolean): GridCoord | undefined {
  if (!leaving || !edge.fanOut || !dirEquals(edge.fanOut.side, side)) return undefined
  return endDocks(graph, edge, leaving, side)[edge.fanOut.dock]
}

/**
 * The docks to search from or to on the side: its free docks, the middle one
 * alone if it is free. A planned fan-out edge has the one dock it was planned. Empty if the side is full: the edge then takes another
 * side (see edge-routing.ts) instead of sharing a dock.
 */
export function freeDocksOfSide(graph: AsciiGraph, edge: AsciiEdge, side: Direction, leaving: boolean): GridCoord[] {
  const planned = plannedDock(graph, edge, side, leaving)
  if (planned) return isDockFree(graph, edge, planned, leaving) ? [planned] : []
  const free = allFreeDocksOfSide(graph, edge, side, leaving)
  const middle = endDocks(graph, edge, leaving, side)[0]!
  return free.length > 0 && gridCoordEquals(free[0]!, middle) ? [middle] : free
}
