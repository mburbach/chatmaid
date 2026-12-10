// ============================================================================
// ASCII renderer — how many docks a side may need
//
// Every end of an edge needs a dock of its own (see dock-assignment.ts), and
// the blocks of all nodes have the same size (see grid-block.ts). Before the
// edges are routed, the busiest node tells how many docks one side may need:
// as many as the edge ends at the node, the ends of a bundle counted once.
// Which side an end takes depends on the places of the nodes, and an edge
// that turns back enters the side the edges leave by. The count is an
// estimate made before placement: a planned bundle may still lose edges
// (long edges, docks taken), and their ends then find a side full and take
// another one (see edge-routing.ts). Counting every such end alone grew the
// blocks and slowed the routing without better pictures.
// An unused fine line of a block costs no room (see fine-lines.ts).
// ============================================================================

import type { AsciiGraph } from './graph-types.js'
import { plannedBundles } from './edge-bundling.js'
import { endFrame, endKey } from './edge-ends.js'

/** The docks a block has at least on a side: the middle and one beside it on each side. */
const MIN_DOCKS = 3

/** The keys of the nodes that own a dock for each edge end of the kind, a bundle owning one for all its edges. */
function dockOwners(graph: AsciiGraph, leaving: boolean): string[] {
  const bundles = plannedBundles(graph).filter(bundle => bundle.sharedLeaving === leaving)
  const bundled = new Set(bundles.flatMap(bundle => bundle.edges))
  const loose = graph.edges.filter(edge => edge.from !== edge.to && !bundled.has(edge))
  return [...loose, ...bundles.map(bundle => bundle.edges[0]!)]
    .filter(edge => !endFrame(edge, leaving))
    .map(edge => endKey(edge, leaving))
}

/** The most owners any one node has among the ends. */
function mostOwnersOfOneNode(owners: string[]): number {
  const counts = new Map<string, number>()
  for (const key of owners) counts.set(key, (counts.get(key) ?? 0) + 1)
  return Math.max(0, ...counts.values())
}

/** The most docks one side of a node may need, at least the docks a block has anyway. */
export function mostDocksOnSide(graph: AsciiGraph): number {
  return Math.max(MIN_DOCKS, mostOwnersOfOneNode([true, false].flatMap(leaving => dockOwners(graph, leaving))))
}
