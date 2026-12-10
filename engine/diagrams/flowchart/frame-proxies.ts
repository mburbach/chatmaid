// ============================================================================
// ASCII renderer — the nodes that stand for a frame in the layout
//
// A frame acts as one block in the layers: an edge that leaves it puts its
// target behind all members of the frame, an edge that enters it puts its
// source before all of them (see flow-pairs.ts). Pseudo-states count, too.
// AsciiEdge.from / .to hold a proxy for such an end, a member of the frame:
// it only tells which subgraph direction applies and where the edge starts
// when the frame lines are not in the grid yet. The proxy is never a dock;
// everything that is about docks, cells, owners or names asks edge-ends.ts.
// What the layers and the tracks need of a frame is chosen here, in one
// place: the member on the rank or the line where the frame is left or entered.
// ============================================================================

import type { AsciiNode, AsciiSubgraph } from './graph-types.js'
import { isHook } from './frame-hooks.js'

/** Whether the node is the start or end pseudo-state of a state diagram, or the hook of an edge (see frame-hooks.ts). */
function isPseudoState(node: AsciiNode): boolean {
  return node.shape === 'state-start' || node.shape === 'state-end' || isHook(node)
}

/** The nodes without the pseudo-states, unless nothing else is left. */
function preferPlain(nodes: AsciiNode[]): AsciiNode[] {
  const plain = nodes.filter(node => !isPseudoState(node))
  return plain.length > 0 ? plain : nodes
}

/** The proxy of a frame for an edge that leaves it (the last plain member) or enters it (the first). */
export function frameProxy(frame: AsciiSubgraph, leaving: boolean): AsciiNode | undefined {
  const members = preferPlain(frame.nodes)
  return leaving ? members.at(-1) : members[0]
}

/** The member that has the largest (leaving) or smallest (entering) value; the first of equals. */
function extreme(frame: AsciiSubgraph, leaving: boolean, valueOf: (node: AsciiNode) => number): AsciiNode {
  const values = frame.nodes.map(valueOf)
  const wanted = leaving ? Math.max(...values) : Math.min(...values)
  return frame.nodes[values.indexOf(wanted)]!
}

/** The member on the last rank (leaving the frame) or the first rank (entering it): the end of the edge in the layers. */
export function layerMember(frame: AsciiSubgraph, ranks: Map<AsciiNode, number>, leaving: boolean): AsciiNode {
  return extreme(frame, leaving, node => ranks.get(node)!)
}

/** The member furthest along (leaving) or least far along (entering) the flow on the grid, whose block is placed. */
export function frontierMember(frame: AsciiSubgraph, leaving: boolean, flow: 'x' | 'y'): AsciiNode {
  return extreme(frame, leaving, node => node.gridCoord![flow])
}
