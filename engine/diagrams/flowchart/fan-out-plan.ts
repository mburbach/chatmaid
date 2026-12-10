// ============================================================================
// ASCII renderer — plan for edges that leave a box side without sharing a dock
//
// Edges of one source that run on along the flow may share a dock only if
// they are of one line style (see dock-assignment.ts). When styles are mixed
// and the targets of one style lie between those of another, any shared
// trunk would cross the lines of the others. So each of these edges gets a
// dock of its own, in the order of its targets: the edge whose target lies nearest
// to the middle of the source takes the middle dock, the ones further out
// the docks further out, each on the side of its target. The outermost
// target then has the outermost dock, and it is routed first so that it
// takes the track farthest from the box: no line has to cross another.
// ============================================================================

import type { AsciiEdge, AsciiGraph, AsciiNode, AsciiSubgraph, Direction, GridCoord } from './graph-types.js'
import { Down, Right, gridKey } from './graph-types.js'
import { endAnchor, endFrame, endKey } from './edge-ends.js'
import { effectiveEdgeDirection } from './edge-routing.js'
import { sideDocks } from './node-docks.js'
import { rebuildGrid } from './grid-block.js'

type Axis = 'x' | 'y'

/** An edge of a fan-out with the place of its target across the flow, relative to the middle of its source. */
interface Branch {
  edge: AsciiEdge
  offset: number
}

/** The side of the source that edges leave by along the flow. */
function flowSide(graph: AsciiGraph, edge: AsciiEdge): Direction {
  return effectiveEdgeDirection(graph, edge) === 'LR' ? Right : Down
}

/** Whether the edge is one a fan-out plan may take: a plain edge from a node to a node further along the flow. */
function isPlannable(graph: AsciiGraph, edge: AsciiEdge): boolean {
  if (edge.bundle || edge.parallel || edge.from === edge.to || endFrame(edge, true) || endFrame(edge, false)) return false
  const flow: Axis = flowSide(graph, edge) === Right ? 'x' : 'y'
  return endAnchor(graph, edge, false)[flow] > endAnchor(graph, edge, true)[flow] + graph.block.last
}

/** The plannable edges of every source, grouped by the source and the side they leave by. */
function fanOutsToPlan(graph: AsciiGraph): AsciiEdge[][] {
  const groups = new Map<string, AsciiEdge[]>()
  for (const edge of graph.edges.filter(edge => isPlannable(graph, edge))) {
    const key = `${endKey(edge, true)}|${flowSide(graph, edge) === Right ? 'x' : 'y'}`
    groups.set(key, [...(groups.get(key) ?? []), edge])
  }
  return [...groups.values()].filter(edges => edges.length > 2)
}

/** The edges in the order of their targets across the flow, each with the offset of its target from the source's middle. */
function branchesInOrder(graph: AsciiGraph, edges: AsciiEdge[]): Branch[] {
  const cross: Axis = flowSide(graph, edges[0]!) === Right ? 'y' : 'x'
  const middle = endAnchor(graph, edges[0]!, true)[cross]
  return edges
    .map((edge, i) => ({ edge, offset: endAnchor(graph, edge, false)[cross] - middle, i }))
    .sort((a, b) => a.offset - b.offset || a.i - b.i)
}

/** What decides whether a branch may share a dock: its line style, if it has no start mark; else it shares none. */
function shareClass(branch: Branch, index: number): string {
  return branch.edge.startEnd === 'none' ? branch.edge.style : `alone:${index}`
}

/**
 * Whether the targets of edges that may share a dock lie apart, with the
 * target of one that may not between them. A shared trunk would then cross
 * the line of the edge in between.
 */
function interleaved(branches: Branch[]): boolean {
  const classes = branches.map((branch, i) => shareClass(branch, i))
  return classes.some((cls, i) => i > 0 && classes[i - 1] !== cls && classes.indexOf(cls) < i)
}

/** The index of the branch whose target lies nearest to the middle of the source: it takes the middle dock. */
function middleBranch(branches: Branch[]): number {
  const distances = branches.map(({ offset }) => Math.abs(offset))
  return distances.indexOf(Math.min(...distances))
}

/**
 * The indexes of the first `count` docks of a side (the middle one first,
 * then pairs, see sideDocks) in the order they stand along the side.
 */
function indexesAlongSide(count: number): number[] {
  const all = Array.from({ length: count }, (_, i) => i)
  const before = all.filter(i => i % 2 === 1).reverse()
  const after = all.filter(i => i > 0 && i % 2 === 0)
  return [...before, 0, ...after]
}

/**
 * Where the row of docks of the branches starts among the docks along the
 * side: the branch right in front of the source takes the middle dock if the
 * row fits that way, otherwise the row is centered.
 */
function firstDock(branches: Branch[], docks: number): number {
  const straight = branches.findIndex(({ offset }) => offset === 0)
  const aligned = Math.floor(docks / 2) - straight
  const fits = straight >= 0 && aligned >= 0 && aligned + branches.length <= docks
  return fits ? aligned : Math.floor((docks - branches.length) / 2)
}

/**
 * Stand the source over its targets: its middle in line with the middle of
 * the median target (the left one of two), so the docks left of the middle serve the targets on the
 * left, the docks right of it those on the right, and a target right below
 * the middle is reached straight. The source stays where it is if the place
 * is taken, or if it has other edges.
 */
function centreSource(graph: AsciiGraph, edges: AsciiEdge[]): void {
  const source = edges[0]!.from
  // Any other edge of the source pulls it to its own neighbour: then it stays in line with that one
  if (graph.edges.some(edge => !edges.includes(edge) && edge.from !== edge.to && (edge.from === source || edge.to === source))) return
  const cross: Axis = flowSide(graph, edges[0]!) === Right ? 'y' : 'x'
  const middles = edges.map(edge => endAnchor(graph, edge, false)[cross] + graph.block.middle).sort((a, b) => a - b)
  // With an even number of targets the left one of the middle two: the docks then stand in the columns of that target
  const median = middles[Math.floor((middles.length - 1) / 2)]!
  const moved = { ...source.gridCoord!, [cross]: Math.round(median - graph.block.middle) }
  if (moved[cross] < 0 || !isFreeFor(graph, source, moved) || !keepsFramesApart(graph, source, moved)) return
  source.gridCoord = moved
  rebuildGrid(graph)
}

/** The area of grid cells that the blocks of the nodes cover together, with `node` standing at `at`. */
function spanOf(graph: AsciiGraph, nodes: AsciiNode[], node: AsciiNode, at: GridCoord): { x0: number; x1: number; y0: number; y1: number } {
  const corners = nodes.map(member => member === node ? at : member.gridCoord!)
  return {
    x0: Math.min(...corners.map(c => c.x)), x1: Math.max(...corners.map(c => c.x)) + graph.block.last,
    y0: Math.min(...corners.map(c => c.y)), y1: Math.max(...corners.map(c => c.y)) + graph.block.last,
  }
}

type Span = ReturnType<typeof spanOf>

const overlap = (a: Span, b: Span) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1

/**
 * Whether the move leaves every frame with its own nodes only, and frames
 * apart unless one holds the other: the frames are drawn around the blocks
 * of their members, so a node that moves out of or into the area of a frame
 * would be cut off, or held by a foreign one.
 */
function keepsFramesApart(graph: AsciiGraph, node: AsciiNode, at: GridCoord): boolean {
  const spans = graph.subgraphs.map(frame => ({ frame, span: spanOf(graph, frame.nodes, node, at) }))
  const holdsForeign = spans.some(({ frame, span }) =>
    graph.nodes.some(other => !frame.nodes.includes(other) && overlap(span, spanOf(graph, [other], node, at))))
  const apart = (a: AsciiSubgraph, b: AsciiSubgraph) => isNested(a, b) || isNested(b, a)
  const overlapping = spans.some(({ frame: a, span: sa }, i) =>
    spans.slice(i + 1).some(({ frame: b, span: sb }) => !apart(a, b) && overlap(sa, sb)))
  return !holdsForeign && !overlapping
}

/** Whether `inner` lies in `outer` or is it. */
function isNested(outer: AsciiSubgraph, inner: AsciiSubgraph): boolean {
  for (let frame: AsciiSubgraph | null = inner; frame; frame = frame.parent) if (frame === outer) return true
  return false
}

/** Whether the block of `node` fits at `at` without touching another node. */
function isFreeFor(graph: AsciiGraph, node: AsciiNode, at: GridCoord): boolean {
  for (let dx = 0; dx < graph.block.size; dx++) {
    for (let dy = 0; dy < graph.block.size; dy++) {
      const owner = graph.grid.get(gridKey({ x: at.x + dx, y: at.y + dy }))
      if (owner && owner !== node) return false
    }
  }
  return true
}

/** The tracks of a fan-out, by distance of the branch from the middle one: the outermost branch takes the first track. */
function trackOf(distance: number, farthest: number): number {
  return farthest - distance
}

/** Plan the docks of one fan-out; leaves the edges alone if the block has too few docks on the side. */
function planFanOut(graph: AsciiGraph, edges: AsciiEdge[]): void {
  const side = flowSide(graph, edges[0]!)
  if (!interleaved(branchesInOrder(graph, edges))) return
  // The docks a side offers do not depend on where the source stands, so a lack of docks is seen before the source moves
  const count = edges.length
  // An odd number of docks keeps the row of docks symmetric around the middle one
  const offered = sideDocks(graph, edges[0]!.from, side, count + (count + 1) % 2).length
  if (offered < count) return
  centreSource(graph, edges)
  const branches = branchesInOrder(graph, edges)
  const along = indexesAlongSide(offered)
  const start = firstDock(branches, offered)
  const middle = middleBranch(branches)
  const distance = (i: number) => Math.abs(i - middle)
  const farthest = Math.max(...branches.map((_, i) => distance(i)))
  // Outermost first: the ones further from the middle take the highest tracks
  const routed = branches.map((_, i) => i).sort((a, b) => distance(b) - distance(a) || a - b)
  branches.forEach(({ edge }, i) => {
    edge.fanOut = { side, dock: along[start + i]!, docks: offered, rank: routed.indexOf(i), track: trackOf(distance(i), farthest) }
  })
}

/** Plan the docks and the routing order of all fan-outs of mixed styles. Needs the bundles. */
export function planFanOuts(graph: AsciiGraph): void {
  for (const edges of fanOutsToPlan(graph)) planFanOut(graph, edges)
}

/**
 * The order with the edges of each planned fan-out rearranged by their rank,
 * in the places that edges of the fan-out held: the other edges stay where they are.
 */
export function outsideInOrder(order: AsciiEdge[]): AsciiEdge[] {
  const result = [...order]
  const places = new Map<string, number[]>()
  order.forEach((edge, i) => {
    if (edge.fanOut) places.set(endKey(edge, true), [...(places.get(endKey(edge, true)) ?? []), i])
  })
  for (const indexes of places.values()) {
    const ranked = indexes.map(i => order[i]!).sort((a, b) => a.fanOut!.rank - b.fanOut!.rank)
    indexes.forEach((place, k) => { result[place] = ranked[k]! })
  }
  return result
}
