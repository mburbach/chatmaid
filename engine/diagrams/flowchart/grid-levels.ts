// ============================================================================
// ASCII renderer — ranks of the nodes along the flow
//
// Like dagre (Mermaid's layout) in two steps: first every node gets the
// longest path from the nodes without parents, then nodes are pulled towards
// their children where that makes the edges shorter in total. Edges that
// close a cycle do not count.
// ============================================================================

import { checkBudget } from '../../core/budget.js'
import type { AsciiGraph, AsciiNode, AsciiEdge } from './graph-types.js'
import { flowPairs, type FlowPair } from './flow-pairs.js'

/** Edges that close a cycle (found by DFS from the roots), ignored for ranking. */
export type BackEdges = Set<AsciiEdge>

/** Rank (0, 1, 2 …) of every node along the flow. */
export type Ranks = Map<AsciiNode, number>

/** Find the edges leading to a node that is still on the DFS stack. */
export function findBackEdges(graph: AsciiGraph, roots: AsciiNode[]): BackEdges {
  const back: BackEdges = new Set()
  const pairs = flowPairs(graph)
  const state = new Map<string, 'open' | 'done'>()
  const visit = (node: AsciiNode): void => {
    state.set(node.name, 'open')
    for (const pair of pairs.filter(p => p.from === node)) {
      const s = state.get(pair.to.name)
      if (s === 'open') back.add(pair.edge)
      else if (s === undefined) visit(pair.to)
    }
    state.set(node.name, 'done')
  }
  for (const node of [...roots, ...graph.nodes]) {
    if (!state.has(node.name)) visit(node)
  }
  return back
}

/** The edges that give the ranks: no back edges, no self edges. */
export function forwardEdges(graph: AsciiGraph, backEdges: BackEdges): AsciiEdge[] {
  return [...new Set(forwardPairs(graph, backEdges).map(pair => pair.edge))]
}

/** The pairs of the forward edges: they give the ranks. */
function forwardPairs(graph: AsciiGraph, backEdges: BackEdges): FlowPair[] {
  return flowPairs(graph).filter(p => !backEdges.has(p.edge) && p.from !== p.to)
}

/**
 * Rank every node: the longest path from the nodes without parents, at least
 * `minRanks`, then tightened (see tightenRanks).
 */
export function rankNodes(graph: AsciiGraph, backEdges: BackEdges, minRanks: Ranks): Ranks {
  const pairs = forwardPairs(graph, backEdges)
  const ranks: Ranks = new Map(graph.nodes.map(n => [n, minRanks.get(n) ?? 0]))
  relax(graph, ranks, pairs, pair => ranks.get(pair.from)! + 1 > ranks.get(pair.to)!
    ? [pair.to, ranks.get(pair.from)! + 1]
    : undefined)
  tightenRanks(graph, ranks, pairs)
  return ranks
}

/**
 * Pull a node down to just above its nearest child if it has more edges
 * going down than coming in: each step down shortens every outgoing edge and
 * lengthens every incoming one, so the edges get shorter in total (the idea
 * of dagre's network simplex, kept simple). A node without parents, like a
 * start state, ends right above its child. With as many edges in as out the
 * node stays (both ranks are equally good). Deterministic and independent of
 * the node order: it repeats until nothing moves.
 */
function tightenRanks(graph: AsciiGraph, ranks: Ranks, pairs: FlowPair[]): void {
  const incoming = new Map<AsciiNode, number>()
  const outgoingOf = new Map<AsciiNode, FlowPair[]>()
  for (const pair of pairs) {
    incoming.set(pair.to, (incoming.get(pair.to) ?? 0) + 1)
    const outgoing = outgoingOf.get(pair.from)
    if (outgoing) outgoing.push(pair)
    else outgoingOf.set(pair.from, [pair])
  }
  relax(graph, ranks, pairs, pair => {
    const node = pair.from
    const outgoing = outgoingOf.get(node)!
    // The step depends on the node only: the other pairs of the node would repeat the work of the first
    if (outgoing[0] !== pair) return undefined
    if (outgoing.length <= (incoming.get(node) ?? 0)) return undefined
    const target = Math.min(...outgoing.map(p => ranks.get(p.to)!)) - 1
    return target > ranks.get(node)! ? [node, target] : undefined
  })
}

/** Apply `step` to every pair until no rank changes. The pairs form a DAG, so this ends. */
function relax(
  graph: AsciiGraph, ranks: Ranks, pairs: FlowPair[], step: (pair: FlowPair) => [AsciiNode, number] | undefined,
): void {
  // Every change moves a node further along, never past the deepest rank
  const limit = (graph.nodes.length + 1) ** 2
  for (let round = 0; round <= limit; round++) {
    let changed = false
    for (const pair of pairs) {
      checkBudget()
      const update = step(pair)
      if (!update) continue
      ranks.set(update[0], update[1])
      changed = true
    }
    if (!changed) return
  }
}
