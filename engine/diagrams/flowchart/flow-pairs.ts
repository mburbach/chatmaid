// ============================================================================
// ASCII renderer — the node pairs an edge orders
//
// Ranks, roots and levels are found by asking which node comes before which.
// An edge answers with the pairs of nodes it puts in order, so these steps
// work on pairs and do not read the ends of an edge themselves. An edge between
// two nodes puts one pair in order: source before target. A frame acts as one
// block: an edge that enters it puts its source before every member of the
// frame, one that leaves it puts every member before its target (pseudo-states
// included); between two frames both apply (see frame-proxies.ts).
// ============================================================================

import type { AsciiEdge, AsciiGraph, AsciiNode } from './graph-types.js'

/** A node that must come before another one, and the edge that says so. */
export interface FlowPair {
  from: AsciiNode
  to: AsciiNode
  edge: AsciiEdge
}

/** The pairs one edge puts in order. */
function pairsOf(edge: AsciiEdge): FlowPair[] {
  const starts = edge.fromFrame ? edge.fromFrame.nodes : [edge.from]
  const ends = edge.toFrame ? edge.toFrame.nodes : [edge.to]
  return starts.flatMap(from => ends.map(to => ({ from, to, edge })))
}

/** The pairs all edges of the graph put in order, edge by edge. */
export function flowPairs(graph: AsciiGraph): FlowPair[] {
  return graph.edges.flatMap(pairsOf)
}

/** The pairs of a graph by the node they start at and by the node they end at, each list in the order of flowPairs. */
export interface FlowIndex {
  from: (node: AsciiNode) => FlowPair[]
  to: (node: AsciiNode) => FlowPair[]
}

/** Indexes the pairs of the graph once, for steps that ask per node: a node then costs its own pairs, not all of them. */
export function flowIndex(graph: AsciiGraph): FlowIndex {
  const byFrom = new Map<AsciiNode, FlowPair[]>()
  const byTo = new Map<AsciiNode, FlowPair[]>()
  for (const pair of flowPairs(graph)) {
    listOf(byFrom, pair.from).push(pair)
    listOf(byTo, pair.to).push(pair)
  }
  return { from: node => byFrom.get(node) ?? [], to: node => byTo.get(node) ?? [] }
}

function listOf(lists: Map<AsciiNode, FlowPair[]>, node: AsciiNode): FlowPair[] {
  let list = lists.get(node)
  if (!list) lists.set(node, list = [])
  return list
}
