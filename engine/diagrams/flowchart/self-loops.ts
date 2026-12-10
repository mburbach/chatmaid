// ============================================================================
// ASCII renderer — sides and docks of self edges
//
// A self edge is a small bracket on the side of its node across the flow:
// the right side in TD, the lower side in LR. It leaves on one dock of that
// side and comes back on the next one, with an arrowhead of its own:
//
//   ╭───────╮
//   │       ├──┐
//   │       │ one
//   │       │◄─┘
//   │   A   ├──┐
//   │       │ two
//   │       │◄─┘
//   ╰───┬───╯
//
// Several loops of a node stand one beside the other, never nested: each has
// two docks of its own, so no two share a dock or a piece of line, and none
// touches the trunk of an edge on another side. They use the docks of the
// side in pairs (see usedLoopDocks): evenly round the text of the box, in LR
// too unless a labelled edge of another kind hangs at the node (then from the
// first corner on), each as small as its label allows. The block has a fine
// line per dock (see mostSelfEdges), which makes the box as high or wide as the loops need.
//
// If the side has no way for the loop (a frame or the border of the picture
// is in the way), the loop takes the opposite side. If that fails too, it is
// routed like any other edge over the free docks of its node (see
// waysOverFreeSides in edge-routing.ts): round a corner, the corners of the
// side across the flow first.
// ============================================================================

import type { AsciiEdge, AsciiGraph, AsciiNode, Direction, GridCoord } from './graph-types.js'
import { Up, Down, Left, Right } from './graph-types.js'
import { loopDocks, sideOfCell } from './node-docks.js'

/** The docks at which a loop leaves and comes back. */
export interface LoopDocks {
  start: GridCoord
  end: GridCoord
}

/** The self edges of the node, in the order of the source. */
function loopsOf(graph: AsciiGraph, node: AsciiNode): AsciiEdge[] {
  return graph.edges.filter(e => e.from === node && e.to === node)
}

/** The nodes with a self edge, per edge list; the list is rebuilt when edges were added or removed. */
const loopNodeCache = new WeakMap<AsciiEdge[], { edgeCount: number; nodes: Set<AsciiNode> }>()

function nodesWithLoops(graph: AsciiGraph): Set<AsciiNode> {
  const cached = loopNodeCache.get(graph.edges)
  if (cached && cached.edgeCount === graph.edges.length) return cached.nodes
  const nodes = new Set<AsciiNode>()
  for (const edge of graph.edges) if (edge.from === edge.to) nodes.add(edge.from)
  loopNodeCache.set(graph.edges, { edgeCount: graph.edges.length, nodes })
  return nodes
}

/** Whether the node has a self edge. A set lookup: the grid sizes ask this for every pair of nodes. */
export function hasSelfEdge(graph: AsciiGraph, node: AsciiNode): boolean {
  return nodesWithLoops(graph).has(node)
}

/**
 * The most self edges any node has, at least one: the number of fine lines
 * a block needs on each side of its middle, as each loop takes two docks.
 */
export function mostSelfEdges(edges: AsciiEdge[]): number {
  const perNode = new Map<AsciiNode, number>()
  for (const edge of edges) {
    if (edge.from === edge.to) perNode.set(edge.from, (perNode.get(edge.from) ?? 0) + 1)
  }
  return Math.max(1, ...perNode.values())
}

/** The side of the node across the flow where the loops stand, and the one opposite to it. */
function loopSides(graphDirection: string): [Direction, Direction] {
  return graphDirection === 'LR' ? [Down, Up] : [Right, Left]
}

/** The sides of the node the two docks of a routed loop lie on. */
function sidesOfDocks(graph: AsciiGraph, node: AsciiNode, loop: AsciiEdge): Direction[] {
  return [true, false].flatMap(leaving => sideOfCell(graph, node, graph.docks.dockOf(loop, leaving)) ?? [])
}

/** The sides the self edges of the node use; no other edge may take them. */
export function selfLoopSides(graph: AsciiGraph, node: AsciiNode): Direction[] {
  const [side] = loopSides(graph.config.graphDirection)
  return loopsOf(graph, node).flatMap(e => e.path.length > 0 ? sidesOfDocks(graph, node, e) : [side])
}

/**
 * The docks planned for the self edge, one pair for each side it may take,
 * the preferred side first (see top of file). Empty if the node has no room
 * for docks.
 */
export function plannedLoopDocks(graph: AsciiGraph, edge: AsciiEdge, graphDirection: string): LoopDocks[] {
  const node = edge.from
  if (edge.to !== node) return []
  const loops = loopsOf(graph, node)
  return loopSides(graphDirection).flatMap(side => {
    const docks = usedLoopDocks(loopDocks(graph, node, side), loops.length, centred(graph, node, graphDirection))
    const index = loops.indexOf(edge)
    return docks.length < 2 * loops.length ? [] : [{ start: docks[2 * index]!, end: docks[2 * index + 1]! }]
  })
}

/**
 * Whether the loops of the node stand evenly round the middle of the box: in
 * TD always, in LR unless a labelled edge of another kind touches the node.
 * Its label can widen the column of the middle dock, and a loop that spans
 * the middle would then make the box as wide as that column. Such a node
 * keeps its loops side by side from the first corner on.
 */
function centred(graph: AsciiGraph, node: AsciiNode, graphDirection: string): boolean {
  if (graphDirection !== 'LR') return true
  return !graph.edges.some(e => e.from !== e.to && (e.from === node || e.to === node) && e.text.length > 0)
}

/**
 * The docks the loops use, two for each loop: the middle ones of the side
 * with the middle dock itself left out, so as many docks lie before the
 * middle as after it and the brackets stand evenly round the text of the box
 * (see grid-sizes.ts). A loop in the middle of an odd number of loops spans
 * the text. Without `centred` the first ones, side by side.
 */
function usedLoopDocks(docks: GridCoord[], loops: number, centred: boolean): GridCoord[] {
  if (docks.length < 2 * loops) return []
  if (!centred) return docks
  if (docks.length < 2 * loops + 1) return []
  const middle = (docks.length - 1) / 2
  return [...docks.slice(middle - loops, middle), ...docks.slice(middle + 1, middle + 1 + loops)]
}

/**
 * Whether a routed loop of the node runs round the dock: out above it and
 * back below it on the same side. The dock is no use for any other edge, its
 * line would cross the loop (see usedLoopDocks).
 */
export function isEnclosedByLoop(graph: AsciiGraph, node: AsciiNode, dock: GridCoord): boolean {
  return loopsOf(graph, node).some(loop => loop.path.length > 0 && liesBetween(dock, loop.path[0]!, loop.path[loop.path.length - 1]!))
}

/** Whether the cell lies on the straight line between two cells, strictly between them. */
function liesBetween(cell: GridCoord, a: GridCoord, b: GridCoord): boolean {
  const between = (value: number, from: number, to: number) => value > Math.min(from, to) && value < Math.max(from, to)
  return (cell.x === a.x && a.x === b.x && between(cell.y, a.y, b.y)) || (cell.y === a.y && a.y === b.y && between(cell.x, a.x, b.x))
}
