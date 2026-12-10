// ============================================================================
// ASCII renderer — one order of the clusters on every rank
//
// A frame spans its items on all ranks of its members, so the items outside it must stand on
// the same side of it on every rank. A cluster is a subgraph, or a single item
// that is in no subgraph at that level. The clusters that share a parent
// (a subgraph, or the whole picture) get one order for all ranks: the mean
// of their indices on the ranks. Each rank then follows that order, so no
// foreign item stands between two members of a frame.
// ============================================================================

import type { AsciiSubgraph } from './graph-types.js'
import type { LayerItem, Layers } from './grid-layers.js'

/** A subgraph, or an item that stands in no subgraph at the level looked at. */
type Cluster = AsciiSubgraph | LayerItem

/** The cluster of an item at nesting depth `depth`. */
export function clusterOf(item: LayerItem, depth: number): Cluster {
  return item.subgraphs[depth] ?? item
}

/** The mean index on the ranks of every cluster at every level, the key of the order of the clusters. */
export function siblingOrder(layers: Layers): Map<Cluster, number> {
  const sums = new Map<Cluster, { total: number; count: number }>()
  for (const layer of layers) {
    layer.forEach((item, index) => {
      for (let depth = 0; depth <= item.subgraphs.length; depth++) {
        const sum = sums.get(clusterOf(item, depth)) ?? { total: 0, count: 0 }
        sums.set(clusterOf(item, depth), { total: sum.total + index, count: sum.count + 1 })
        if (item.subgraphs[depth] === undefined) break
      }
    })
  }
  return new Map([...sums].map(([cluster, { total, count }]) => [cluster, total / count]))
}

/** Put the clusters of every rank in the order of siblingOrder, level by level; items of a cluster keep their order. */
export function alignClusters(layers: Layers): void {
  const order = siblingOrder(layers)
  layers.forEach((layer, rank) => { layers[rank] = arrange(layer, 0, order) })
}

function arrange(items: LayerItem[], depth: number, order: Map<Cluster, number>): LayerItem[] {
  const groups = new Map<Cluster, LayerItem[]>()
  for (const item of items) {
    const key = clusterOf(item, depth)
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  const sorted = [...groups].sort(([a], [b]) => order.get(a)! - order.get(b)!)
  return sorted.flatMap(([key, group]) => (key === group[0] ? group : arrange(group, depth + 1, order)))
}
