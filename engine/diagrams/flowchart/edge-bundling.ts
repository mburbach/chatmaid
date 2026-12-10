// ============================================================================
// ASCII renderer — edge bundling for parallel links
//
// Analyzes edges to find parallel links (A & B --> C or A --> B & C) and
// groups them into bundles. An end is a node or a subgraph frame (see
// edge-ends.ts); the shared end of a bundle is described in bundle-ends.ts.
// Bundled edges share a visual junction point where they merge/split,
// creating cleaner diagrams.
//
// This module provides:
//   - analyzeEdgeBundles(): Finds and creates bundles from graph edges
//   - calculateJunctionPoint(): Computes optimal merge/split locations
//   - routeBundledEdges(): Routes edges through junction points
// ============================================================================

import { endAnchor, endDocks, endFrame, endKey } from './edge-ends.js'
import { sharedDock, sharedLeaving } from './bundle-ends.js'
import { isBarState } from './compact-state.js'
import type { AsciiGraph, AsciiEdge, AsciiSubgraph, EdgeBundle, GridCoord } from './graph-types.js'
import { Up, Down, Left, Right, Middle } from './graph-types.js'
import { combineCosts, getPath, mergePath } from './pathfinder.js'
import { frameStepCost } from './frame-cost.js'
import { boxCells } from './route-search.js'
import { edgeOwner, type EdgeOccupancy } from './edge-occupancy.js'
import { junctionRows } from './grid-tracks.js'
import { getNodeSubgraph } from './grid-subgraphs.js'
import { warnUnroutedEdge } from './warnings.js'

// ============================================================================
// Bundle analysis
// ============================================================================

/**
 * Analyze graph edges and create bundles for parallel links.
 *
 * Groups edges by:
 * - Fan-in: Multiple edges sharing the same target (A & B --> C)
 * - Fan-out: Multiple edges sharing the same source (A --> B & C)
 *
 * Only creates bundles when:
 * - Graph direction is TD (top-down) - LR routing handles merging naturally;
 *   a fork or join bar is bundled in LR too (see fork-bars.ts)
 * - 2+ edges share the endpoint
 * - All edges have the same style (solid/dotted/thick)
 * - None of the edges have labels (labels would overlap at junction), unless
 *   the shared end is a bar: its junction is the bar, the labels stand on the lines beside it
 * - Edges are not self-loops and do not skip ranks (a long edge has its own
 *   lane through its slots, see grid-layers.ts)
 * - The dock is free: a bundle leaves a node or frame at its bottom center and
 *   enters at its top center, and two bundles must not share such a dock (their
 *   lines would join into one arrow)
 *
 * @returns Array of bundles. Each edge can belong to at most one bundle.
 */
export function analyzeEdgeBundles(graph: AsciiGraph, longEdges: Set<AsciiEdge> = new Set()): EdgeBundle[] {
  const bundles: EdgeBundle[] = []
  const bundledEdges = new Set<AsciiEdge>()
  const docks: BundleDocks = { exits: new Set(), entries: new Set() }

  // Fan-in first (edges sharing a target), then fan-out for the remaining edges.
  // A second edge between the same nodes runs beside the first with its own
  // arrow (see edgeOwner), so it joins no bundle.
  const unbundled = graph.config.unbundled
  const candidates = graph.edges.filter((e, i) => e.from !== e.to && runsWithFlow(graph, e) && (!longEdges.has(e) || endsAtBar(e)) && !e.parallel
    && !unbundled?.has(i))
  bundles.push(...createFanInBundles(graph, candidates, bundledEdges, docks))
  bundles.push(...createFanOutBundles(graph, candidates, bundledEdges, docks))

  return bundles
}

/** A group of edges that bundle: they share one end, the source (fan-out) or the target (fan-in). */
export interface PlannedBundle {
  edges: AsciiEdge[]
  sharedLeaving: boolean
}

/**
 * The groups of edges that analyzeEdgeBundles will bundle, judged by the
 * edges alone (before the nodes have a place): where a group is bundled
 * nevertheless depends on the places of the nodes.
 */
export function plannedBundles(graph: AsciiGraph): PlannedBundle[] {
  const candidates = graph.edges.filter(e => e.from !== e.to && !e.parallel)
  const fanIn = fanInGroups(graph, candidates)
  const taken = new Set(fanIn.flat())
  const fanOut = groupByEnd(candidates.filter(e => !taken.has(e)), true).filter(group => canBundle(group, graph, true))
  return [
    ...fanIn.map(edges => ({ edges, sharedLeaving: false })),
    ...fanOut.map(edges => ({ edges, sharedLeaving: true })),
  ]
}

/** The keys (see endKey) of the ends whose bottom center (exits) or top center (entries) a bundle already uses. */
interface BundleDocks {
  exits: Set<string>
  entries: Set<string>
}

/** Group edges by shared end: the target (fan-in) or the source (fan-out). */
function groupByEnd(edges: AsciiEdge[], leaving: boolean): AsciiEdge[][] {
  const groups = new Map<string, AsciiEdge[]>()
  for (const edge of edges) {
    const key = endKey(edge, leaving)
    groups.set(key, [...(groups.get(key) ?? []), edge])
  }
  return [...groups.values()]
}

/** Group edges by target and bundle each group that qualifies (A & B --> C). */
function createFanInBundles(
  graph: AsciiGraph, candidates: AsciiEdge[], bundledEdges: Set<AsciiEdge>, docks: BundleDocks,
): EdgeBundle[] {
  const bundles: EdgeBundle[] = []
  for (const group of fanInGroups(graph, candidates)) {
    const edges = group.filter(e => !docks.exits.has(endKey(e, true)))
    const target = endKey(group[0]!, false)
    if (edges.length < 2 || docks.entries.has(target)) continue
    edges.forEach(e => docks.exits.add(endKey(e, true)))
    docks.entries.add(target)
    bundles.push(makeBundle('fan-in', edges, bundledEdges))
  }
  return bundles
}

/**
 * The groups of candidate edges that will be bundled as fan-in (A & B --> C),
 * one group per target.
 */
function fanInGroups(graph: AsciiGraph, candidates: AsciiEdge[]): AsciiEdge[][] {
  return groupByEnd(candidates, false).filter(edges => edges.length >= 2 && canBundle(edges, graph, false))
}

/** Group not yet bundled edges by source and bundle each qualifying group (A --> B & C). */
function createFanOutBundles(
  graph: AsciiGraph, candidates: AsciiEdge[], bundledEdges: Set<AsciiEdge>, docks: BundleDocks,
): EdgeBundle[] {
  const bundles: EdgeBundle[] = []
  for (const group of groupByEnd(candidates.filter(e => !bundledEdges.has(e)), true)) {
    const edges = group.filter(e => !docks.entries.has(endKey(e, false)))
    const source = endKey(group[0]!, true)
    if (edges.length < 2 || docks.exits.has(source) || !canBundle(edges, graph, true)) continue

    docks.exits.add(source)
    edges.forEach(e => docks.entries.add(endKey(e, false)))
    bundles.push(makeBundle('fan-out', edges, bundledEdges))
  }
  return bundles
}

/**
 * True if the target lies further along the flow than the source: the line
 * where the target is entered lies below the line where the source is left (TD),
 * the column where it is entered right of the column where the source is left (LR).
 * Back edges and edges within one row keep their own route: the junction would
 * lie on the wrong side of the end and the way to the entry point would be blocked.
 */
function runsWithFlow(graph: AsciiGraph, edge: AsciiEdge): boolean {
  const flow = graph.config.graphDirection === 'LR' ? 'x' : 'y'
  return endAnchor(graph, edge, false)[flow] > endAnchor(graph, edge, true)[flow]
}

/** Create a bundle for the given edges and mark every edge as bundled. */
function makeBundle(type: EdgeBundle['type'], edges: AsciiEdge[], bundledEdges: Set<AsciiEdge>): EdgeBundle {
  const bundle: EdgeBundle = {
    type,
    edges: [...edges],
    junctionPoint: null,
    sharedPath: [],
    junctionDir: Middle,
    sharedNodeDir: Middle,
  }

  // Mark edges as bundled
  for (const edge of edges) {
    edge.bundle = bundle
    bundledEdges.add(edge)
  }
  return bundle
}

/** The subgraph an end lies in: for a frame end the one around the frame, else around the node. */
function endSubgraph(graph: AsciiGraph, edge: AsciiEdge, leaving: boolean): AsciiSubgraph | null {
  const frame = endFrame(edge, leaving)
  return frame ? frame.parent : getNodeSubgraph(graph, leaving ? edge.from : edge.to)
}

/** Whether the edge starts or ends at a fork or join bar (and not at a frame). */
function endsAtBar(edge: AsciiEdge): boolean {
  return (isBarState(edge.from) && !edge.fromFrame) || (isBarState(edge.to) && !edge.toFrame)
}

/** Whether the end the edges share (their source if `leaving`, else their target) is a fork or join bar. */
function sharesBar(edges: AsciiEdge[], leaving: boolean): boolean {
  const edge = edges[0]!
  return !endFrame(edge, leaving) && isBarState(leaving ? edge.from : edge.to)
}

/**
 * Check if a group of edges can be bundled together.
 * Returns false if edges have different styles or end marks, any have labels
 * (not so at a bar, whose junction takes none), or if the ends lie in
 * different subgraphs (which creates complex routing). Only a bar is bundled
 * in LR. Subgraph frames count as ends like nodes.
 */
function canBundle(edges: AsciiEdge[], graph: AsciiGraph, leaving: boolean): boolean {
  if (edges.length < 2) return false
  const bar = sharesBar(edges, leaving)
  if (graph.config.graphDirection !== 'TD' && !bar) return false

  const firstStyle = edges[0]!.style
  const firstEnd = edges[0]!.endEnd
  const firstFromSg = endSubgraph(graph, edges[0]!, true)
  const firstToSg = endSubgraph(graph, edges[0]!, false)

  for (const edge of edges) {
    // Different styles can't be bundled (would look confusing)
    if (edge.style !== firstStyle) return false

    // Bundles share one end mark at the target and have no start mark
    if (edge.startEnd !== 'none' || edge.endEnd !== firstEnd) return false

    // Edges with labels can't be bundled (labels would overlap at junction)
    if (edge.text.length > 0 && !bar) return false

    // Don't bundle if edges span different subgraph boundaries
    // (creates complex routing that doesn't look good)
    const fromSg = endSubgraph(graph, edge, true)
    const toSg = endSubgraph(graph, edge, false)
    if (fromSg !== firstFromSg || toSg !== firstToSg) return false

    // Don't bundle if source and target are in different subgraphs
    // (cross-boundary edges have special routing needs)
    if (fromSg !== toSg) return false
  }

  return true
}

// ============================================================================
// Junction point calculation
// ============================================================================

/**
 * Calculate the optimal junction point for a bundle.
 *
 * For fan-in (A & B --> C):
 *   - Junction is placed between the sources and the target
 *   - In TD: in the bundle's track above the target, in line with it
 *   - In LR: left of the target, vertically centered between sources
 *
 * For fan-out (A --> B & C):
 *   - Junction is placed between the source and the targets
 *   - In TD: in the bundle's track below the source, in line with it
 *   - In LR: right of the source, vertically centered between targets
 */
function calculateJunctionPoint(
  graph: AsciiGraph,
  bundle: EdgeBundle,
  row: number | undefined,
): GridCoord {
  const td = graph.config.graphDirection === 'TD'
  const dock = sharedDock(graph, bundle)
  const fanIn = !sharedLeaving(bundle)

  if (td) {
    // In the track of the bundle (grid-tracks.ts), in line with the dock of the shared end
    const fallback = fanIn ? graph.frames.gapBefore('y', dock.y) : graph.frames.gapAfter('y', dock.y)
    return { x: dock.x, y: row ?? fallback }
  }
  return { x: fanIn ? graph.frames.gapBefore('x', dock.x) : graph.frames.gapAfter('x', dock.x), y: dock.y }
}

/** Bottom center (TD) or right center (LR) of the start of the edge (node or subgraph frame): where it leaves. */
function exitPoint(graph: AsciiGraph, edge: AsciiEdge): GridCoord {
  return endDocks(graph, edge, true, graph.config.graphDirection === 'TD' ? Down : Right)[0]!
}

/** Top center (TD) or left center (LR) of the end of the edge (node or subgraph frame): where it enters. */
function entryPoint(graph: AsciiGraph, edge: AsciiEdge): GridCoord {
  return endDocks(graph, edge, false, graph.config.graphDirection === 'TD' ? Up : Left)[0]!
}

/**
 * Find a path between two points; fall back to a straight two-point path and
 * warn about each edge that runs along the segment.
 */
function routeSegment(
  graph: AsciiGraph, occupancy: EdgeOccupancy, from: GridCoord, to: GridCoord, edges: AsciiEdge[],
): GridCoord[] {
  const cost = combineCosts(occupancy.stepCost([edgeOwner(edges[0]!)], [to]), frameStepCost(graph.frames, [from], [to], boxCells(graph)))
  const path = getPath(graph.grid, from, to, cost, graph.fineLines, graph.frames)
  if (path) return mergePath(path)
  for (const edge of edges) warnUnroutedEdge(graph, edge)
  return [from, to]
}

/**
 * Route all edges in a bundle through the junction point.
 *
 * For fan-in bundles:
 *   1. Route each source → junction (stored in edge.pathToJunction)
 *   2. Route junction → target (stored in bundle.sharedPath)
 *
 * For fan-out bundles:
 *   1. Route source → junction (stored in bundle.sharedPath)
 *   2. Route junction → each target (stored in edge.pathToJunction)
 */
function routeBundledEdges(
  graph: AsciiGraph, bundle: EdgeBundle, row: number | undefined, occupancy: EdgeOccupancy,
): void {
  bundle.junctionPoint = calculateJunctionPoint(graph, bundle, row)

  if (bundle.type === 'fan-in') {
    routeFanIn(graph, bundle, bundle.junctionPoint, occupancy)
  } else {
    routeFanOut(graph, bundle, bundle.junctionPoint, occupancy)
  }
}

/** Set the edge directions used for drawing a bundled edge. */
function setBundledEdgeDirs(graph: AsciiGraph, edge: AsciiEdge): void {
  const td = graph.config.graphDirection === 'TD'
  edge.startDir = td ? Down : Right
  edge.endDir = td ? Up : Left
}

/** Sources converge to the junction, then the junction leads to the target. */
function routeFanIn(graph: AsciiGraph, bundle: EdgeBundle, junction: GridCoord, occupancy: EdgeOccupancy): void {
  const td = graph.config.graphDirection === 'TD'
  bundle.junctionDir = td ? Up : Left
  bundle.sharedNodeDir = td ? Down : Right

  // Route junction → target (shared path)
  bundle.sharedPath = routeSegment(graph, occupancy, junction, sharedDock(graph, bundle), bundle.edges)

  // Route each source → junction
  for (const edge of bundle.edges) {
    edge.pathToJunction = routeSegment(graph, occupancy, exitPoint(graph, edge), junction, [edge])
    setBundledEdgeDirs(graph, edge)

    // Build full path for grid size calculation: source → junction → target
    graph.docks.setPath(edge, [...edge.pathToJunction, ...bundle.sharedPath.slice(1)])
  }
}

/** Source leads to the junction, then the junction splits to the targets. */
function routeFanOut(graph: AsciiGraph, bundle: EdgeBundle, junction: GridCoord, occupancy: EdgeOccupancy): void {
  const td = graph.config.graphDirection === 'TD'
  bundle.junctionDir = td ? Down : Right
  bundle.sharedNodeDir = td ? Up : Left

  // Route source → junction (shared path)
  bundle.sharedPath = routeSegment(graph, occupancy, sharedDock(graph, bundle), junction, bundle.edges)

  // Route junction → each target
  for (const edge of bundle.edges) {
    edge.pathToJunction = routeSegment(graph, occupancy, junction, entryPoint(graph, edge), [edge])
    setBundledEdgeDirs(graph, edge)

    // Build full path for grid size calculation: source → junction → target
    graph.docks.setPath(edge, [...bundle.sharedPath, ...edge.pathToJunction.slice(1)])
  }
}

/**
 * Process all bundles in a graph: calculate junction points, route the edges
 * around the lines of other owners and record them in the occupancy.
 */
export function processBundles(graph: AsciiGraph, occupancy: EdgeOccupancy): void {
  const rows = junctionRows(graph)
  for (const bundle of graph.bundles) {
    routeBundledEdges(graph, bundle, rows.get(bundle), occupancy)
    for (const edge of bundle.edges) occupancy.record(edgeOwner(edge), edge.path)
  }
}
