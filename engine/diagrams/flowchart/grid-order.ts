// ============================================================================
// ASCII renderer — order of the boxes and slots on each rank
//
// Like dagre: every item moves to the mean position (barycenter) of its
// neighbours on the rank above (top-down sweep) or below (bottom-up sweep).
// The first top-down sweep sets the order; further sweeps are kept only if
// they cross fewer edges. Ties keep the current order, which starts as the
// declaration order, so simple diagrams keep their usual layout. The items
// of one subgraph stay together.
// ============================================================================

import { checkBudget } from '../../core/budget.js'
import type { LayerItem, Layers } from './grid-layers.js'

/** How many extra sweeps (alternating up and down) try to remove crossings. */
const IMPROVING_SWEEPS = 4

type Side = 'up' | 'down'

/** Order every rank of `layers` in place. */
export function orderLayers(layers: Layers): void {
  // The first rank is not sorted by a sweep, but its subgraphs must be one piece too
  if (layers.length > 0) layers[0] = groupBySubgraph(layers[0]!)
  sweep(layers, 'up')
  let best = copyLayers(layers)
  let bestCrossings = countCrossings(layers)
  for (let i = 0; i < IMPROVING_SWEEPS && bestCrossings > 0; i++) {
    sweep(layers, i % 2 === 0 ? 'down' : 'up')
    const crossings = countCrossings(layers)
    if (crossings < bestCrossings) {
      best = copyLayers(layers)
      bestCrossings = crossings
    }
  }
  best.forEach((layer, rank) => { layers[rank] = layer })
}

/**
 * One sweep: order each rank by its neighbours on the `side` rank, which is
 * already in order (`up`: top-down, `down`: bottom-up).
 */
function sweep(layers: Layers, side: Side): void {
  const ranks = layers.map((_, rank) => rank)
  const sequence = side === 'up' ? ranks.slice(1) : ranks.slice(0, -1).reverse()
  for (const rank of sequence) {
    const neighbourRank = layers[side === 'up' ? rank - 1 : rank + 1]!
    layers[rank] = groupBySubgraph(byBarycenter(layers[rank]!, neighbourRank, side))
  }
}

/**
 * Sort the items by the mean index of their neighbours on the `side` rank;
 * ties keep the current order. Items without such neighbours (a start state
 * pulled down to its child) follow at the end, so they do not take the place
 * under a parent away from its child.
 */
function byBarycenter(layer: LayerItem[], neighbours: LayerItem[], side: Side): LayerItem[] {
  const index = new Map(neighbours.map((item, i) => [item, i]))
  const barycenter = (item: LayerItem) => {
    if (item[side].length === 0) return Infinity
    return item[side].reduce((sum, n) => sum + index.get(n)!, 0) / item[side].length
  }
  return layer
    .map((item, i) => ({ item, i, value: barycenter(item) }))
    .sort((a, b) => (a.value === b.value ? 0 : a.value < b.value ? -1 : 1) || a.i - b.i)
    .map(entry => entry.item)
}

/**
 * Keep the items of each subgraph next to each other, nested subgraphs
 * inside their parent. A group stands where its first item stood.
 */
function groupBySubgraph(items: LayerItem[], depth = 0): LayerItem[] {
  const groups: LayerItem[][] = []
  const bySubgraph = new Map<unknown, LayerItem[]>()
  for (const item of items) {
    const subgraph = item.subgraphs[depth]
    if (!subgraph) { groups.push([item]); continue }
    const group = bySubgraph.get(subgraph)
    if (group) { group.push(item); continue }
    const created = [item]
    bySubgraph.set(subgraph, created)
    groups.push(created)
  }
  return groups.flatMap(group => group[0]!.subgraphs[depth] ? groupBySubgraph(group, depth + 1) : group)
}

/** Number of crossing pairs of edge pieces between all neighbouring ranks. */
export function countCrossings(layers: Layers): number {
  let total = 0
  for (let rank = 0; rank + 1 < layers.length; rank++) {
    checkBudget()
    const below = new Map(layers[rank + 1]!.map((item, i) => [item, i]))
    const pieces = layers[rank]!.flatMap((item, i) => item.down.flatMap(d => {
      const lower = below.get(d)
      return lower === undefined ? [] : [[i, lower] as const]
    }))
    total += countInversions(pieces, layers[rank + 1]!.length)
  }
  return total
}

/**
 * The pairs of pieces (upper, lower) that cross: one lies further left above
 * and further right below than the other. Pieces that share an end do not
 * cross. In O(n log n): go through the pieces by upper end and ask a Fenwick
 * tree over the lower ends how many earlier pieces end further right.
 */
function countInversions(pieces: readonly (readonly [number, number])[], lowerCount: number): number {
  const sorted = [...pieces].sort((a, b) => a[0] - b[0])
  const tree = new Array<number>(lowerCount + 1).fill(0)
  let inserted = 0
  let crossings = 0
  for (let start = 0; start < sorted.length;) {
    checkBudget()
    let end = start
    while (end < sorted.length && sorted[end]![0] === sorted[start]![0]) end++
    // All pieces of one upper end are asked before any of them is inserted
    for (let i = start; i < end; i++) crossings += inserted - prefixCount(tree, sorted[i]![1])
    for (let i = start; i < end; i++) addPiece(tree, sorted[i]![1])
    inserted += end - start
    start = end
  }
  return crossings
}

/** How many inserted pieces end at the lower position `at` or further left. */
function prefixCount(tree: number[], at: number): number {
  let count = 0
  for (let i = at + 1; i > 0; i -= i & -i) count += tree[i]!
  return count
}

function addPiece(tree: number[], at: number): void {
  for (let i = at + 1; i < tree.length; i += i & -i) tree[i]!++
}

function copyLayers(layers: Layers): Layers {
  return layers.map(layer => [...layer])
}
