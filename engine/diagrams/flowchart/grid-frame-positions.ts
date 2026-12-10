// ============================================================================
// ASCII renderer — positions on the ranks with room for frames
//
// A frame spans from its first to its last member over the ranks of its members. An item
// that is not a member must stand outside that span: behind the last member
// if it comes after the frame in the order of the clusters (see
// grid-frame-order.ts), in front of the first member if it comes before.
// Starting from the positions without frames, items only move further
// along their rank, until no frame holds a foreign item.
// ============================================================================

import type { AsciiSubgraph } from './graph-types.js'
import { clusterOf, siblingOrder } from './grid-frame-order.js'
import type { LayerItem, Layers } from './grid-layers.js'

/** A frame with its members and the items beside it that must stay out, split by the side they stand on. */
interface FrameRule {
  members: LayerItem[]
  before: LayerItem[]
  after: LayerItem[]
}

/** Move the items of `positions` (in strides) until every frame holds its own items only. Returns the same map. */
export function assignFramedPositions(layers: Layers, positions: Map<LayerItem, number>): Map<LayerItem, number> {
  const rules = frameRules(layers)
  const limit = positions.size * (rules.length + 1) + 1
  for (let pass = 0; pass < limit; pass++) {
    const moved = rules.map(rule => keepOut(rule, positions)).concat(keepApart(layers, positions))
    if (!moved.some(Boolean)) break
  }
  return positions
}

/** One rule for every subgraph that has members. */
function frameRules(layers: Layers): FrameRule[] {
  const order = siblingOrder(layers)
  const items = layers.flat()
  const frames = new Set(items.flatMap(item => item.subgraphs))
  return [...frames].map(frame => ruleOf(frame, items, order, layers))
}

function ruleOf(frame: AsciiSubgraph, items: LayerItem[], order: Map<object, number>, layers: Layers): FrameRule {
  const depth = depthOf(frame)
  const members = items.filter(item => item.subgraphs[depth] === frame)
  const first = members[0]!
  // The frame spans the ranks of its members only; an item on another rank is above or below it
  const ranks = members.map(item => item.rank)
  const [top, bottom] = [Math.min(...ranks), Math.max(...ranks)]
  const siblings = items.filter(item =>
    item.subgraphs[depth] !== frame && item.rank >= top && item.rank <= bottom && sameParent(item, first, depth))
  // A cluster beside the frame stays beside it on every rank: its other items count too
  const sideOf = new Map<unknown, boolean>()
  for (const item of siblings) {
    const key = clusterOf(item, depth)
    if (!sideOf.has(key)) sideOf.set(key, standsBefore(item, members, order.get(key)! < order.get(frame)!, layers))
  }
  const beside = items.filter(item => sideOf.has(clusterOf(item, depth)) && sameParent(item, first, depth))
  return {
    members,
    before: beside.filter(item => sideOf.get(clusterOf(item, depth))),
    after: beside.filter(item => !sideOf.get(clusterOf(item, depth))),
  }
}

/**
 * Whether the item stands before the frame. On a rank that has members the
 * place in the rank tells; on any other rank the order of the clusters.
 */
function standsBefore(item: LayerItem, members: LayerItem[], byOrder: boolean, layers: Layers): boolean {
  const layer = layers[item.rank]!
  const firstMember = layer.findIndex(other => members.includes(other))
  return firstMember < 0 ? byOrder : layer.indexOf(item) < firstMember
}

function depthOf(frame: AsciiSubgraph): number {
  return frame.parent === null ? 0 : 1 + depthOf(frame.parent)
}

/** Whether both items lie in the same subgraphs down to the level above `depth`. */
function sameParent(a: LayerItem, b: LayerItem, depth: number): boolean {
  return a.subgraphs.slice(0, depth).every((sg, i) => b.subgraphs[i] === sg) && a.subgraphs.length >= depth
}

/** Push members behind the items before the frame and the items after it behind the members. True if something moved. */
function keepOut(rule: FrameRule, positions: Map<LayerItem, number>): boolean {
  let moved = false
  const at = (item: LayerItem) => positions.get(item)!
  if (rule.before.length > 0) {
    const start = Math.max(...rule.before.map(at)) + 1
    for (const member of rule.members) moved = raise(positions, member, start) || moved
  }
  if (rule.after.length > 0) {
    const end = Math.max(...rule.members.map(at)) + 1
    for (const item of rule.after) moved = raise(positions, item, end) || moved
  }
  return moved
}

/** Items on one rank keep one stride apart, in order. True if something moved. */
function keepApart(layers: Layers, positions: Map<LayerItem, number>): boolean {
  let moved = false
  for (const layer of layers) {
    layer.forEach((item, i) => {
      if (i > 0) moved = raise(positions, item, positions.get(layer[i - 1]!)! + 1) || moved
    })
  }
  return moved
}

function raise(positions: Map<LayerItem, number>, item: LayerItem, least: number): boolean {
  if (positions.get(item)! >= least) return false
  positions.set(item, least)
  return true
}
