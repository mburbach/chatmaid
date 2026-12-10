// ============================================================================
// ASCII renderer — direction system and edge path determination
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/direction.go + cmd/mapping_edge.go.
// Handles direction constants, edge attachment point selection,
// and dual-path comparison for optimal edge routing.
// ============================================================================

import type { GridCoord, Direction, AsciiEdge, AsciiGraph } from './graph-types.js'
import { Up, Down, Left, Right, UpperRight, UpperLeft, LowerRight, LowerLeft, Middle, dirEquals } from './graph-types.js'
import { endAnchor, endDocks, entersBarFromBehind, isAgainstFlow, isBarEnd, reverseEnds, sameEnds, sideOfEndCell } from './edge-ends.js'
import { SIDES } from './node-docks.js'
import { dockOfPath } from './dock-ledger.js'
import { dockConflicts, freeDocksOfSide, onMiddleDocks } from './dock-assignment.js'
import { hasSelfEdge, plannedLoopDocks } from './self-loops.js'
import { pathLength, searchBetweenSides, searchRoute } from './route-search.js'
import { routeWithFewerCrossings } from './crossing-retry.js'
import { betterDocking, shorterViaMiddles } from './edge-redocking.js'
import { mergePath } from './pathfinder.js'
import { troubledByFrames } from './frame-cost.js'
import { getNodeSubgraph } from './grid-subgraphs.js'
import { warnUnroutedEdge } from './warnings.js'
import { barSides } from './compact-state.js'
import { isHook } from './frame-hooks.js'
import { barRouteCost } from './bar-spans.js'
import { routeOwner, type EdgeOccupancy } from './edge-occupancy.js'

// ============================================================================
// Direction utilities
// ============================================================================

function getOpposite(d: Direction): Direction {
  if (d === Up) return Down
  if (d === Down) return Up
  if (d === Left) return Right
  if (d === Right) return Left
  if (d === UpperRight) return LowerLeft
  if (d === UpperLeft) return LowerRight
  if (d === LowerRight) return UpperLeft
  if (d === LowerLeft) return UpperRight
  return Middle
}

/**
 * Determine 8-way direction from one coordinate to another.
 * Uses the coordinate difference to pick one of 8 cardinal/ordinal directions.
 */
export function determineDirection(from: { x: number; y: number }, to: { x: number; y: number }): Direction {
  if (from.x === to.x) {
    return from.y < to.y ? Down : Up
  } else if (from.y === to.y) {
    return from.x < to.x ? Right : Left
  } else if (from.x < to.x) {
    return from.y < to.y ? LowerRight : UpperRight
  } else {
    return from.y < to.y ? LowerLeft : UpperLeft
  }
}

// ============================================================================
// Start/end direction selection for edges
// ============================================================================

type DirQuad = [Direction, Direction, Direction, Direction]

/**
 * Preferred/alternative directions for the four diagonal cases, as
 * [preferredStart, preferredEnd, alternativeStart, alternativeEnd] per graph direction.
 */
const DIAGONAL_DIRS: { dir: Direction; LR: DirQuad; TD: DirQuad }[] = [
  { dir: LowerRight, LR: [Down, Left, Right, Up],    TD: [Right, Up, Down, Left] },
  { dir: UpperRight, LR: [Up, Left, Right, Down],    TD: [Right, Down, Up, Left] },
  { dir: LowerLeft,  LR: [Down, Down, Left, Up],     TD: [Left, Up, Down, Right] },
  { dir: UpperLeft,  LR: [Down, Down, Left, Down],   TD: [Right, Right, Up, Right] },
]

/** The same direction for preferred and alternative: go the natural way. */
function naturalDirs(d: Direction): DirQuad {
  return [d, getOpposite(d), d, getOpposite(d)]
}

/** Whether the target lies against the flow of the graph. */
function isBackwardsDirection(d: Direction, graphDirection: string): boolean {
  return graphDirection === 'LR'
    ? (dirEquals(d, Left) || dirEquals(d, UpperLeft) || dirEquals(d, LowerLeft))
    : (dirEquals(d, Up) || dirEquals(d, UpperLeft) || dirEquals(d, UpperRight))
}

/**
 * Directions for an edge that runs straight against the flow (diagonals are
 * handled elsewhere). It goes round the right side (TD) or the lower side
 * (LR), unless a self edge stands there (see self-loops.ts): then round the
 * opposite side.
 */
function backwardsDirs(d: Direction, graphDirection: string, loopsInTheWay: boolean): DirQuad {
  if (graphDirection === 'LR' && dirEquals(d, Left)) return loopsInTheWay ? [Up, Up, Left, Right] : [Down, Down, Left, Right]
  if (graphDirection === 'TD' && dirEquals(d, Up)) return loopsInTheWay ? [Left, Left, Up, Down] : [Right, Right, Up, Down]
  return naturalDirs(d)
}

/**
 * The directions of an edge with the sides of a fork or join put right: such a
 * bar takes the edges along the flow on its flow sides (the ones that enter on
 * the entering side, the ones that leave on the leaving side, whatever the other
 * end is). An edge against the flow goes round the branches instead, from the
 * end of the bar (see isAgainstFlow): preferably on the right (below in LR),
 * else on the other side.
 */
function alongBars(graph: AsciiGraph, edge: AsciiEdge, dirs: DirQuad): DirQuad {
  const leavesBar = isBarEnd(edge, true)
  const entersBar = isBarEnd(edge, false)
  if (!leavesBar && !entersBar) return dirs
  const { leaving, entering } = barSides(graph)
  if (entersBarFromBehind(graph, edge)) return [againstBars(graph)[0], leaving, againstBars(graph)[2], leaving]
  if (isAgainstFlow(graph, edge)) return againstBars(graph)
  const [start, end, altStart, altEnd] = dirs
  return [leavesBar ? leaving : start, entersBar ? entering : end, leavesBar ? leaving : altStart, entersBar ? entering : altEnd]
}

/** Both ends of an edge against the flow on the ends of a bar: round the right side, else the left (below, else above, in LR). */
function againstBars(graph: AsciiGraph): DirQuad {
  const [first, second] = graph.config.graphDirection === 'LR' ? [Down, Up] : [Right, Left]
  return [first, first, second, second]
}

/**
 * Determine preferred and alternative start/end directions for an edge.
 * Returns [preferredStart, preferredEnd, alternativeStart, alternativeEnd].
 *
 * The edge routing tries both pairs and picks the shorter path.
 * Direction selection depends on relative node positions and graph direction (LR vs TD).
 */
function determineStartAndEndDir(
  graph: AsciiGraph,
  edge: AsciiEdge,
  graphDirection: string,
): DirQuad {
  return alongBars(graph, edge, naturalAndAlternativeDirs(graph, edge, graphDirection))
}

/** The directions an edge between two different ends takes by the places of its ends. */
function naturalAndAlternativeDirs(graph: AsciiGraph, edge: AsciiEdge, graphDirection: string): DirQuad {
  const d = determineDirection(endAnchor(graph, edge, true), endAnchor(graph, edge, false))

  const diagonal = DIAGONAL_DIRS.find(entry => dirEquals(d, entry.dir))
  if (diagonal) return graphDirection === 'LR' ? diagonal.LR : diagonal.TD

  if (isBackwardsDirection(d, graphDirection)) return backwardsDirs(d, graphDirection, hasSelfEdge(graph, edge.from) || hasSelfEdge(graph, edge.to))

  // Default: go in the natural direction
  return naturalDirs(d)
}

// ============================================================================
// Edge path determination
// ============================================================================

/** The two candidate routes of an edge with their start and end points. */
interface RouteCandidates {
  preferredDir: Direction
  preferredOppositeDir: Direction
  alternativeDir: Direction
  alternativeOppositeDir: Direction
  prefFrom: GridCoord
  prefTo: GridCoord
  preferredPath: GridCoord[] | null
  alternativePath: GridCoord[] | null
}

/** Assign direction pair and path to the edge. */
function applyRoute(graph: AsciiGraph, edge: AsciiEdge, startDir: Direction, endDir: Direction, path: GridCoord[]): void {
  edge.startDir = startDir
  edge.endDir = endDir
  graph.docks.setPath(edge, path)
}

/** Assign a route whose sides are those its end docks lie on. */
function applyDockedRoute(graph: AsciiGraph, edge: AsciiEdge, path: GridCoord[]): void {
  const [startDir, endDir] = [true, false].map(leaving => sideOfEndCell(graph, edge, leaving, dockOfPath(path, leaving))!)
  applyRoute(graph, edge, startDir!, endDir!, path)
}

/**
 * Effective direction for edge routing: a subgraph direction override applies
 * when both nodes are in the same subgraph, otherwise the graph's direction
 * (not source's effective direction).
 */
export function effectiveEdgeDirection(graph: AsciiGraph, edge: AsciiEdge): string {
  const sourceSg = getNodeSubgraph(graph, edge.from)
  const targetSg = getNodeSubgraph(graph, edge.to)
  return (sourceSg && sourceSg === targetSg && sourceSg.direction)
    ? sourceSg.direction
    : graph.config.graphDirection
}

/**
 * Run the A* search for the preferred route first, then for the alternative.
 * Each side offers its free docks (see dock-assignment.ts).
 */
function findRouteCandidates(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, dirs: DirQuad): RouteCandidates {
  const [preferredDir, preferredOppositeDir, alternativeDir, alternativeOppositeDir] = dirs

  // Try preferred path
  const prefStarts = freeDocksOfSide(graph, edge, preferredDir, true)
  const prefGoals = freeDocksOfSide(graph, edge, preferredOppositeDir, false)
  const preferredPath = searchBetweenSides(graph, edge, occupancy, prefStarts, prefGoals)

  // Try alternative path
  const altStarts = freeDocksOfSide(graph, edge, alternativeDir, true)
  const altGoals = freeDocksOfSide(graph, edge, alternativeOppositeDir, false)
  const alternativePath = searchBetweenSides(graph, edge, occupancy, altStarts, altGoals)

  return {
    preferredDir, preferredOppositeDir, alternativeDir, alternativeOppositeDir,
    prefFrom: lastResortDock(graph, edge, preferredDir, true, prefStarts),
    prefTo: lastResortDock(graph, edge, preferredOppositeDir, false, prefGoals),
    preferredPath, alternativePath,
  }
}

/**
 * The dock of the unrouted fallback line (see routeByCandidates): a free dock
 * of the side or, if every side the edge may take is full, its preferred one.
 */
function lastResortDock(graph: AsciiGraph, edge: AsciiEdge, side: Direction, leaving: boolean, free: GridCoord[]): GridCoord {
  return free[0] ?? endDocks(graph, edge, leaving, side)[0]!
}

/**
 * If the same edge exists in the opposite direction (A → B and B → A), the
 * back edge takes the detour. Otherwise it lies on the forward edge, and the
 * arrows and labels of both edges stand on top of each other.
 */
function shouldDetourForReverse(graph: AsciiGraph, edge: AsciiEdge, c: RouteCandidates): boolean {
  return hasReverse(graph, edge) && !dirEquals(c.preferredDir, c.alternativeDir)
}

/** Whether the same edge exists in the opposite direction (A → B and B → A). */
function hasReverse(graph: AsciiGraph, edge: AsciiEdge): boolean {
  return graph.edges.some(e => e !== edge && reverseEnds(e, edge))
}

/**
 * An edge must not end on a dock another edge holds (see dock-assignment.ts).
 * Otherwise both lie on the same line and one of them is not visible. A
 * route that had to dock beside the middle of a side, because another edge
 * holds the middle, counts as a clash too: a route through free middle docks
 * comes first, so a picture without such a conflict stays as it was. That
 * does not hold when the route through the middle is a detour (see
 * DETOUR_RATIO): docking beside the middle is then the lesser evil.
 */
function clashesWithOtherEdges(graph: AsciiGraph, edge: AsciiEdge, path: GridCoord[], other: GridCoord[]): boolean {
  if (dockConflicts(graph, edge, path) > 0) return true
  if (onMiddleDocks(graph, edge, path)) return false
  return !isDetourAgainst(graph, other, path)
}

/** Whether the route is more than DETOUR_RATIO times as long as the one it is compared with. */
function isDetourAgainst(graph: AsciiGraph, route: GridCoord[], reference: GridCoord[]): boolean {
  return pathLength(graph, route) > DETOUR_RATIO * pathLength(graph, reference)
}

/**
 * Whether forcing the detour of a back edge is worth it: not when the detour
 * crosses more lines of other edges than the other route does.
 */
function detourForReverseWins(
  graph: AsciiGraph,
  edge: AsciiEdge,
  c: RouteCandidates,
  occupancy: EdgeOccupancy,
  detour: GridCoord[],
  alternative: GridCoord[],
): boolean {
  if (!shouldDetourForReverse(graph, edge, c)) return false
  const crossings = (path: GridCoord[]) => occupancy.crossings(routeOwner(edge, path[0]), path)
  return crossings(detour) <= crossings(alternative)
}

/**
 * Both paths found: pick the shorter one, unless a clash or the detour of a
 * back edge decides (see clashesWithOtherEdges and detourForReverseWins).
 */
function chooseBetweenPaths(
  graph: AsciiGraph,
  edge: AsciiEdge,
  c: RouteCandidates,
  preferredPath: GridCoord[],
  alternativePath: GridCoord[],
  occupancy: EdgeOccupancy,
): void {
  const mergedPreferred = mergePath(preferredPath)
  const mergedAlternative = mergePath(alternativePath)
  const detourForReverse = detourForReverseWins(graph, edge, c, occupancy, mergedPreferred, mergedAlternative)
  const preferredClashes = clashesWithOtherEdges(graph, edge, mergedPreferred, mergedAlternative)
  const alternativeClashes = clashesWithOtherEdges(graph, edge, mergedAlternative, mergedPreferred)

  const shorter = mergedPreferred.length <= mergedAlternative.length
  // A route through the room in front of a bar loses against one round it, however long that is
  const barPreferred = barRouteCost(graph, edge, mergedPreferred)
  const barAlternative = barRouteCost(graph, edge, mergedAlternative)
  const takePreferred = barPreferred !== barAlternative ? barPreferred < barAlternative
    : detourForReverse || (alternativeClashes && !preferredClashes)
      || (shorter && !(preferredClashes && !alternativeClashes))
  if (takePreferred) {
    applyRoute(graph, edge, c.preferredDir, c.preferredOppositeDir, mergedPreferred)
  } else {
    applyRoute(graph, edge, c.alternativeDir, c.alternativeOppositeDir, mergedAlternative)
  }
}

/**
 * How many times longer than another route a route must be to count as a
 * detour: a route between middle docks against a clean one between free middle
 * docks (see shorterViaMiddles), and the route through the middle against one
 * beside it (see clashesWithOtherEdges).
 */
const DETOUR_RATIO = 2

/**
 * Determine the path for an edge by trying two candidate routes (preferred + alternative)
 * and picking the shorter one. Sets edge.path, edge.startDir, edge.endDir.
 *
 * When both A* paths fail (common for edges crossing subgraph boundaries), falls back
 * to a direct path using the start/end points. This ensures edges always have a path
 * for arrowhead rendering.
 *
 * Uses the effective direction for edge routing, respecting subgraph direction overrides
 * when both source and target are in the same subgraph.
 */
export function determinePath(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy): void {
  edge.rerouted = false // this runs twice for an edge (see refuseBlockedUnderside); only the last route counts
  routeByCandidates(graph, edge, occupancy)
  // Self edges keep their sides. Any other edge may still move to better docks
  if (edge.from === edge.to || edge.fanOut) return
  preferMiddleDocks(graph, edge, occupancy)
  if (needsBetterDocks(graph, edge, occupancy)) moveToBetterDocks(graph, edge, occupancy)
  if (graph.config.noCrossingRetry?.has(graph.edges.indexOf(edge))) return
  const fewerCrossings = routeWithFewerCrossings(graph, edge, occupancy)
  if (!fewerCrossings) return
  applyDockedRoute(graph, edge, fewerCrossings)
  edge.rerouted = true
}

/**
 * The second search for fewer crossings once more, after all edges are routed: `occupancy`
 * holds the lines of all other edges (see rerouteUnbundled in bundle-crossings.ts). The edges
 * determinePath keeps out of the second search stay out. Returns whether the route changed.
 */
export function retryAgainstAllLines(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy): boolean {
  if (edge.from === edge.to || edge.fanOut || graph.config.noCrossingRetry?.has(graph.edges.indexOf(edge))) return false
  const fewerCrossings = routeWithFewerCrossings(graph, edge, occupancy, { leavesWithFlow: true })
  if (!fewerCrossings) return false
  applyDockedRoute(graph, edge, fewerCrossings)
  edge.rerouted = true
  return true
}

/**
 * A way through free middle docks replaces the route if it is clearly
 * shorter. A parallel edge stays beside its twin, even if that way is shorter.
 */
function preferMiddleDocks(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy): void {
  if (routedTwin(graph, edge) !== undefined) return
  const ratio = onMiddleDocks(graph, edge, edge.path) ? DETOUR_RATIO : 1
  const viaMiddles = shorterViaMiddles(graph, edge, occupancy, ratio)
  if (viaMiddles) applyDockedRoute(graph, edge, viaMiddles)
}

/** Whether the route touches a foreign line, crosses a line of its own owner or ends on a dock another edge holds. */
function needsBetterDocks(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy): boolean {
  const lines = graph.fineLines.withOpen(edge.path)
  const touchesForeign = occupancy.penalty(routeOwner(edge, edge.path[0]), edge.path, lines) > 0 || troubledByFrames(graph.frames, edge.path, lines)
  return touchesForeign || dockConflicts(graph, edge, edge.path) > 0
}

function moveToBetterDocks(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy): void {
  const better = betterDocking(graph, edge, occupancy)
  if (better) applyDockedRoute(graph, edge, better)
}

/**
 * The routed edge between the same nodes in the same direction that comes
 * before this one (see AsciiEdge.parallel), if any. Self edges have none:
 * they take their own corners (see self-loops.ts).
 */
function routedTwin(graph: AsciiGraph, edge: AsciiEdge): AsciiEdge | undefined {
  if (!edge.parallel || edge.from === edge.to) return undefined
  return graph.edges.find(e => e !== edge && sameEnds(e, edge)
    && (e.parallel ?? 0) < edge.parallel! && e.path.length > 0)
}

/**
 * The ways to try for the edge, in turn. A self edge tries the corner of the side
 * across the flow first (see loopCornerWay). A parallel edge first leaves and enters on the sides
 * of its twin, if they have free docks, so the two run side by side
 * whatever their order in the source; otherwise, and then, the way from the
 * direction table.
 */
function wayChoices(graph: AsciiGraph, edge: AsciiEdge, direction: string): DirQuad[] {
  if (edge.from === edge.to) return [loopCornerWay(direction)]
  if (isHook(edge.from)) return [alongFlow(direction)]
  if (edge.fanOut) return [[edge.fanOut.side, getOpposite(edge.fanOut.side), edge.fanOut.side, getOpposite(edge.fanOut.side)]]
  const own = determineStartAndEndDir(graph, edge, direction)
  const twin = routedTwin(graph, edge)
  const roomBesideTwin = twin && freeDocksOfSide(graph, edge, twin.startDir, true).length > 0
    && freeDocksOfSide(graph, edge, twin.endDir, false).length > 0
  return roomBesideTwin ? [[twin.startDir, twin.endDir, twin.startDir, twin.endDir], own] : [own]
}

/** The first way for a self edge: out on the side along the flow, back on the side across it (TD: down, right; LR: right, down). */
function loopCornerWay(direction: string): DirQuad {
  const [along, across] = direction === 'LR' ? [Right, Down] : [Down, Right]
  return [along, across, across, along]
}

/** An edge from a hook leaves along the flow and enters its target against it, like the edges of a bar. */
function alongFlow(direction: string): DirQuad {
  const [leaving, entering] = direction === 'LR' ? [Right, Left] : [Down, Up]
  return [leaving, entering, leaving, entering]
}

/** The first of the ways that has a path, with its candidates; undefined if none has. */
function firstRoutable(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy, ways: DirQuad[]): RouteCandidates | undefined {
  for (const dirs of ways) {
    const candidates = findRouteCandidates(graph, edge, occupancy, dirs)
    if (candidates.preferredPath !== null || candidates.alternativePath !== null) return candidates
  }
  return undefined
}

/**
 * The ways over the sides that still have a free dock at both ends, for an
 * edge whose own ways found no path because their sides are full: any side
 * pair, as the edge shares no dock (see dock-assignment.ts). A self edge
 * takes only corners (see cornersOfSelfEdge).
 */
function waysOverFreeSides(graph: AsciiGraph, edge: AsciiEdge): DirQuad[] {
  const hasRoom = (side: Direction, leaving: boolean) => freeDocksOfSide(graph, edge, side, leaving).length > 0
  const ways = SIDES.filter(from => hasRoom(from, true)).flatMap(from =>
    SIDES.filter(to => hasRoom(to, false)).map((to): DirQuad => [from, to, from, to]))
  return edge.from === edge.to ? cornersOfSelfEdge(ways, graph.config.graphDirection) : ways
}

/**
 * The ways of a self edge among the ways: round a corner of the box, the
 * corners of the side across the flow first. Opposite sides make no loop, and
 * on one side start and end could get the same dock.
 */
function cornersOfSelfEdge(ways: DirQuad[], direction: string): DirQuad[] {
  const across = direction === 'LR' ? Down : Right
  const touchesAcross = ([from, to]: DirQuad) => dirEquals(from, across) || dirEquals(to, across)
  const corners = ways.filter(([from, to]) => !dirEquals(from, to) && !dirEquals(from, getOpposite(to)))
  return [...corners.filter(touchesAcross), ...corners.filter(way => !touchesAcross(way))]
}

/**
 * The candidates for the edge's ways in turn (see wayChoices): the first
 * with a path, then the first over free sides (see waysOverFreeSides), else
 * the first.
 */
function findRoutableCandidates(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy): RouteCandidates {
  const choices = wayChoices(graph, edge, effectiveEdgeDirection(graph, edge))
  return firstRoutable(graph, edge, occupancy, choices)
    ?? firstRoutable(graph, edge, occupancy, waysOverFreeSides(graph, edge))
    ?? findRouteCandidates(graph, edge, occupancy, choices[0]!)
}

/**
 * A self edge with planned docks (see self-loops.ts) takes the route between
 * them, on the first side that has one. Returns false if there is none.
 */
function routeOnPlannedDocks(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy): boolean {
  for (const planned of plannedLoopDocks(graph, edge, effectiveEdgeDirection(graph, edge))) {
    const found = searchRoute(graph, edge, occupancy, [planned.start], [planned.end])
    if (!found) continue
    applyDockedRoute(graph, edge, mergePath(found))
    return true
  }
  return false
}

/** The routing of determinePath without the check for foreign edges. */
function routeByCandidates(graph: AsciiGraph, edge: AsciiEdge, occupancy: EdgeOccupancy): void {
  if (routeOnPlannedDocks(graph, edge, occupancy)) return
  const c = findRoutableCandidates(graph, edge, occupancy)

  // Case 1: Both paths found — pick the shorter one
  if (c.preferredPath !== null && c.alternativePath !== null) {
    chooseBetweenPaths(graph, edge, c, c.preferredPath, c.alternativePath, occupancy)
    return
  }

  // Case 2: Only preferred path found
  if (c.preferredPath !== null) {
    applyRoute(graph, edge, c.preferredDir, c.preferredOppositeDir, mergePath(c.preferredPath))
    return
  }

  // Case 3: Only alternative path found
  if (c.alternativePath !== null) {
    applyRoute(graph, edge, c.alternativeDir, c.alternativeOppositeDir, mergePath(c.alternativePath))
    return
  }

  // Case 4: Both paths failed — create a direct fallback path
  // This happens for edges crossing subgraph boundaries where A* can't find
  // a clear route. We create a direct path from source to target exit points
  // so arrowheads can still be rendered correctly. The user gets a warning.
  warnUnroutedEdge(graph, edge)
  applyRoute(graph, edge, c.preferredDir, c.preferredOppositeDir, [c.prefFrom, c.prefTo])
}
