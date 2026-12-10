// ============================================================================
// ASCII renderer — the states drawn after the edges
//
// Start, end and choice of a state diagram are small 5x3 boxes in the middle
// of their cell (see pseudo-states.ts). Only start and end have one dock per
// side by their size (see node-docks.ts); a choice docks like any box.
// Fork and join are bars across their branches (see fork-bars.ts): the node
// itself takes the least room a node can take and draws nothing, its edges
// leave and enter along the flow.
// ============================================================================

import type { AsciiEdge, AsciiGraph, AsciiNode, Direction } from './graph-types.js'
import { Up, Down, Left, Right } from './graph-types.js'

/** Whether the node is drawn as a small box in the middle of its cell. */
export function isCompactState(node: AsciiNode): boolean {
  return node.shape === 'state-start' || node.shape === 'state-end' || node.shape === 'state-choice'
}

/** Whether the node is a fork or join, drawn as a bar across its branches. */
export function isBarState(node: AsciiNode): boolean {
  return node.shape === 'state-fork' || node.shape === 'state-join'
}

/** The sides of a bar that edges leave by and enter by: along the flow of the graph. */
export function barSides(graph: AsciiGraph): { leaving: Direction; entering: Direction } {
  return graph.config.graphDirection === 'LR' ? { leaving: Right, entering: Left } : { leaving: Down, entering: Up }
}

/**
 * Whether the edge is in a bundle at a fork or join: the one that ends at the bar
 * (fan-in) or the one that starts at it (fan-out). The junction of the
 * bundle becomes the bar, the edge keeps the line between its other end and the bar.
 */
export function isBarBundled(edge: AsciiEdge): boolean {
  const bundle = edge.bundle
  return bundle !== undefined && isBarState(bundle.type === 'fan-out' ? edge.from : edge.to)
}
