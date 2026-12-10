// ============================================================================
// ASCII renderer — placement by ranks, like dagre
//
// 1. Rank the nodes (grid-levels.ts).
// 2. Split every edge that skips ranks: it gets a slot on each rank in
//    between (dagre's dummy nodes). No box is placed on a slot, so the edge
//    finds a free way; in the drawing a slot is only a thin lane.
// 3. Order boxes and slots on each rank (grid-order.ts).
// 4. Give each item its position on the rank in that order, from the left
//    (TD) or top (LR), in line with a neighbour above where the order
//    allows.
// ============================================================================

import type { AsciiEdge, AsciiGraph, AsciiNode, AsciiSubgraph, GridCoord } from './graph-types.js'
import { reserveBlock } from './grid-block.js'
import { getNodeSubgraph } from './grid-subgraphs.js'
import { layerMember } from './frame-proxies.js'
import { forwardEdges, rankNodes, type BackEdges, type Ranks } from './grid-levels.js'
import { orderLayers } from './grid-order.js'
import { alignClusters } from './grid-frame-order.js'
import { assignFramedPositions } from './grid-frame-positions.js'

/** A box or a slot of a long edge on one rank. */
export interface LayerItem {
  /** The node of a box; null for a slot. */
  node: AsciiNode | null
  rank: number
  /** Neighbours on the rank above and below (pieces of edges). */
  up: LayerItem[]
  down: LayerItem[]
  /** The subgraphs the item lies in, outermost first. */
  subgraphs: AsciiSubgraph[]
}

/** The items of every rank, in order. */
export type Layers = LayerItem[][]

/** What the placement by ranks leaves for the later steps. */
export interface RankedPlacement {
  /** The slots as block corners, so the grid can give them their thin lanes. */
  slots: GridCoord[]
  /** The edges that skip ranks, i.e. run through slots. */
  longEdges: Set<AsciiEdge>
}

/** Place all nodes by ranks and order (see the file comment). */
export function placeByRanks(graph: AsciiGraph, backEdges: BackEdges, minRanks: Ranks): RankedPlacement {
  const ranks = rankNodes(graph, backEdges, minRanks)
  const layers = buildLayers(graph, ranks, backEdges)
  orderLayers(layers)
  const framed = graph.subgraphs.length > 0
  if (framed) alignClusters(layers)
  const positions = assignPositions(layers)
  const slots = reserveBoxes(graph, framed ? assignFramedPositions(layers, positions) : positions)
  const longEdges = new Set(forwardEdges(graph, backEdges).filter(e => {
    const ends = layerEnds(e, ranks)
    return ranks.get(ends.to)! - ranks.get(ends.from)! > 1
  }))
  return { slots, longEdges }
}

/** The items of every rank: the boxes in declaration order, then the slots in edge order. */
function buildLayers(graph: AsciiGraph, ranks: Ranks, backEdges: BackEdges): Layers {
  const layers: Layers = []
  const add = (item: LayerItem) => { (layers[item.rank] ??= []).push(item); return item }
  const boxes = new Map(graph.nodes.map(node => [node, add(newItem(node, ranks.get(node)!, subgraphChain(graph, node)))]))
  for (const edge of forwardEdges(graph, backEdges)) linkLongEdge(layerEnds(edge, ranks), boxes, add)
  linkShortBackEdges(backEdges, boxes, ranks)
  // Ranks without any item (cannot happen after ranking, but keep the array dense)
  for (let rank = 0; rank < layers.length; rank++) layers[rank] ??= []
  return layers
}

/** Reserve the block of every box and return the corners of the slots. */
function reserveBoxes(graph: AsciiGraph, positions: Map<LayerItem, number>): GridCoord[] {
  const slots: GridCoord[] = []
  for (const [item, position] of positions) {
    const corner = cornerOf(graph, item.rank, position)
    if (item.node) reserveBlock(graph, item.node, corner)
    else slots.push(corner)
  }
  return slots
}

function newItem(node: AsciiNode | null, rank: number, subgraphs: AsciiSubgraph[]): LayerItem {
  return { node, rank, up: [], down: [], subgraphs }
}

/**
 * The nodes an edge connects in the layers. An end at a frame is the member
 * of the frame that lies nearest to the other end: on its first rank for an
 * edge that enters it, on its last rank for one that leaves it.
 */
function layerEnds(edge: AsciiEdge, ranks: Ranks): { from: AsciiNode; to: AsciiNode } {
  return {
    from: edge.fromFrame ? layerMember(edge.fromFrame, ranks, true) : edge.from,
    to: edge.toFrame ? layerMember(edge.toFrame, ranks, false) : edge.to,
  }
}

/** Connect source and target over a slot on every rank in between. */
function linkLongEdge(
  edge: { from: AsciiNode; to: AsciiNode }, boxes: Map<AsciiNode, LayerItem>, add: (item: LayerItem) => LayerItem,
): void {
  const from = boxes.get(edge.from)!
  const to = boxes.get(edge.to)!
  const shared = sharedSubgraphs(from.subgraphs, to.subgraphs)
  let previous = from
  for (let rank = from.rank + 1; rank < to.rank; rank++) {
    const slot = add(newItem(null, rank, shared))
    link(previous, slot)
    previous = slot
  }
  link(previous, to)
}

/** A back edge between neighbouring ranks also pulls its ends together (no slots for back edges). */
function linkShortBackEdges(backEdges: BackEdges, boxes: Map<AsciiNode, LayerItem>, ranks: Ranks): void {
  for (const edge of backEdges) {
    const ends = layerEnds(edge, ranks)
    const a = boxes.get(ends.from)!
    const b = boxes.get(ends.to)!
    if (Math.abs(a.rank - b.rank) !== 1) continue
    if (a.rank < b.rank) link(a, b)
    else link(b, a)
  }
}

function link(upper: LayerItem, lower: LayerItem): void {
  upper.down.push(lower)
  lower.up.push(upper)
}

/** The subgraphs around a node, outermost first. */
function subgraphChain(graph: AsciiGraph, node: AsciiNode): AsciiSubgraph[] {
  const chain: AsciiSubgraph[] = []
  for (let sg = getNodeSubgraph(graph, node); sg; sg = sg.parent) chain.unshift(sg)
  return chain
}

/** The common outer part of two subgraph chains. */
function sharedSubgraphs(a: AsciiSubgraph[], b: AsciiSubgraph[]): AsciiSubgraph[] {
  const shared: AsciiSubgraph[] = []
  for (let i = 0; i < Math.min(a.length, b.length) && a[i] === b[i]; i++) shared.push(a[i]!)
  return shared
}

/**
 * Position (in strides) of every item: one after the other in rank order,
 * moved further only to stand in line with its preferred position.
 */
function assignPositions(layers: Layers): Map<LayerItem, number> {
  const positions = new Map<LayerItem, number>()
  for (const layer of layers) {
    let next = 0
    for (const item of layer) {
      const position = Math.max(next, preferredPosition(item, positions) ?? next)
      positions.set(item, position)
      next = position + 1
    }
  }
  return positions
}

/**
 * Where an item would like to stand: in line with a neighbour on the rank
 * above. A long edge comes first, so it runs straight (slot under slot, its
 * target under the last slot), as in dagre. Otherwise the median neighbour
 * (the left one of two), so a child stands under its parent.
 */
function preferredPosition(item: LayerItem, positions: Map<LayerItem, number>): number | undefined {
  const slot = item.up.find(up => up.node === null)
  if (slot) return positions.get(slot)
  const above = item.up.map(up => positions.get(up)!).sort((a, b) => a - b)
  return above[Math.floor((above.length - 1) / 2)]
}

function cornerOf(graph: AsciiGraph, rank: number, position: number): GridCoord {
  const level = rank * graph.block.stride
  const cross = position * graph.block.stride
  return graph.config.graphDirection === 'LR' ? { x: level, y: cross } : { x: cross, y: level }
}
