// ============================================================================
// ASCII renderer — node placement parent by parent
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/graph.go + cmd/mapping_node.go.
// Used when a subgraph has its own direction: roots first, then each child
// one level past its deepest parent (longest path), in its edge's direction.
// A child of an edge in another direction stands beside its parent.
// ============================================================================

import { flowIndex, type FlowIndex } from './flow-pairs.js'
import type { GridCoord, AsciiGraph, AsciiNode } from './graph-types.js'
import { gridKey } from './graph-types.js'
import { reserveBlock } from './grid-block.js'
import { getEffectiveDirection, getNodeSubgraph } from './grid-subgraphs.js'
import type { BackEdges } from './grid-levels.js'
import { isHook } from './frame-hooks.js'

/** The root nodes, split into the ones placed at level 0 and the ones placed one level in. */
export interface RootGroups {
  external: AsciiNode[]
  inSubgraph: AsciiNode[]
}

/** Next free position on each level (column in LR, row in TD). Levels grow as needed, a level not yet used starts at 0. */
type LevelPositions = Map<number, number>

/** Place the roots, then the children until no more can be placed. */
export function placeParentByParent(graph: AsciiGraph, roots: RootGroups, backEdges: BackEdges): void {
  const highest: LevelPositions = new Map()
  const flow = flowIndex(graph)
  for (const node of hooksLast(graph, roots.external)) placeRootAtLevel(graph, node, 0, highest)
  for (const node of hooksLast(graph, roots.inSubgraph)) placeRootAtLevel(graph, node, graph.block.stride, highest)
  let placed = roots.external.length + roots.inSubgraph.length
  placeChildNodes(graph, flow, placed, highest, backEdges)
  // A group that no root leads to (a cycle entered from another subgraph only) starts at its first node
  for (let loose = firstUnplaced(graph); loose; loose = firstUnplaced(graph)) {
    placeRootAtLevel(graph, loose, 0, highest)
    placed = graph.nodes.filter(node => node.gridCoord !== null).length
    placeChildNodes(graph, flow, placed, highest, backEdges)
  }
}

/** Whether the node is a hook (see frame-hooks.ts) in a frame that flows another way than the diagram. */
function isCrossHook(graph: AsciiGraph, node: AsciiNode): boolean {
  return isHook(node) && getEffectiveDirection(graph, node) !== graph.config.graphDirection
}

/** The nodes with the hooks of cross frames behind the others: such a hook stands beside the first node of its frame (see placeBesideRoot). */
function hooksLast(graph: AsciiGraph, nodes: AsciiNode[]): AsciiNode[] {
  return [...nodes.filter(node => !isCrossHook(graph, node)), ...nodes.filter(node => isCrossHook(graph, node))]
}

function firstUnplaced(graph: AsciiGraph): AsciiNode | undefined {
  return graph.nodes.find(node => node.gridCoord === null)
}

/** Next free position on `level`, 0 when nothing was placed there yet. */
function nextPosition(levels: LevelPositions, level: number): number {
  return levels.get(level) ?? 0
}

/** Mark `position` as taken on `level`: the next free position is one node stride further. */
function advance(graph: AsciiGraph, levels: LevelPositions, level: number, position: number): void {
  levels.set(level, position + graph.block.stride)
}

/** Get all direct children of a node (targets of outgoing edges). */
function getChildren(graph: AsciiGraph, flow: FlowIndex, node: AsciiNode): AsciiNode[] {
  return hooksLast(graph, flow.from(node).map(pair => pair.to))
}

/**
 * Reserve a block in the grid for a node (see grid-block.ts).
 * If the requested position is occupied, shift by one stride of grid units
 * (in the perpendicular direction based on effective direction) until a free spot is found.
 *
 * @param effectiveDir - Optional direction override. If not provided, uses the node's
 *                       effective direction (subgraph direction if in a subgraph with override,
 *                       otherwise graph direction).
 */
function reserveSpotInGrid(
  graph: AsciiGraph,
  node: AsciiNode,
  requested: GridCoord,
  effectiveDir?: 'LR' | 'TD',
): GridCoord {
  if (!Number.isFinite(requested.x) || !Number.isFinite(requested.y)) {
    throw new Error(`Cannot place node "${node.name}" at an invalid grid position (${requested.x}, ${requested.y})`)
  }
  // Determine direction for collision handling
  const dir = effectiveDir ?? getEffectiveDirection(graph, node)

  let coord = requested
  // Collision — shift perpendicular to main flow direction
  while (graph.grid.has(gridKey(coord))) {
    coord = nextCandidate(graph, coord, dir)
  }

  reserveBlock(graph, node, coord)
  return coord
}

/** Next position to try after a collision: one stride further along y in LR, along x in TD. */
function nextCandidate(graph: AsciiGraph, coord: GridCoord, dir: 'LR' | 'TD'): GridCoord {
  return dir === 'LR'
    ? { x: coord.x, y: coord.y + graph.block.stride }
    : { x: coord.x + graph.block.stride, y: coord.y }
}

/** Direction of an edge: the subgraph direction only if both ends share a subgraph with an override. */
export function getEdgeDirection(graph: AsciiGraph, from: AsciiNode, to: AsciiNode): 'LR' | 'TD' {
  const fromSg = getNodeSubgraph(graph, from)
  const toSg = getNodeSubgraph(graph, to)
  return (fromSg && fromSg === toSg && fromSg.direction)
    ? fromSg.direction
    : graph.config.graphDirection
}

/** Place a root node at `level`, in the next free slot of that level. */
function placeRootAtLevel(
  graph: AsciiGraph, node: AsciiNode, level: number, highestPositionPerLevel: LevelPositions,
): void {
  if (placeBesideRoot(graph, node)) return
  const dir = graph.config.graphDirection
  const position = nextPosition(highestPositionPerLevel, level)
  const requested: GridCoord = dir === 'LR'
    ? { x: level, y: position }
    : { x: position, y: level }
  reserveSpotInGrid(graph, graph.nodes[node.index]!, requested)
  advance(graph, highestPositionPerLevel, level, position)
}

/**
 * Place a hook beside the node of its frame that stands first, if the frame
 * flows another way than the diagram. The starts of such a frame line up
 * along its flow, and the line of the hook would run through the ones in
 * between. The hook asks for the spot of that node instead, which is taken,
 * so it shifts across the flow of the frame (see reserveSpotInGrid).
 * Returns false if the node is no such hook or has no node beside it yet.
 */
function placeBesideRoot(graph: AsciiGraph, hook: AsciiNode): boolean {
  if (!isCrossHook(graph, hook)) return false
  const frame = getNodeSubgraph(graph, hook)
  const first = graph.nodes.find(other => other !== hook && other.gridCoord !== null && getNodeSubgraph(graph, other) === frame)
  if (!first) return false
  reserveSpotInGrid(graph, graph.nodes[hook.index]!, first.gridCoord!)
  return true
}

/** Level of `child` along `dir`: one past the deepest placed parent (longest path from the roots). */
function getChildLevel(
  graph: AsciiGraph, flow: FlowIndex, child: AsciiNode, dir: 'LR' | 'TD', backEdges: BackEdges,
): number {
  let level = 0
  for (const { from, edge } of flow.to(child)) {
    const gc = from.gridCoord
    if (backEdges.has(edge) || gc === null) continue
    if (getEdgeDirection(graph, from, child) !== dir) continue
    level = Math.max(level, (dir === 'LR' ? gc.x : gc.y) + graph.block.stride)
  }
  return level
}

/** True once every parent reached over a non-back edge is placed. */
function allParentsPlaced(flow: FlowIndex, child: AsciiNode, backEdges: BackEdges): boolean {
  return flow.to(child).every(({ from, edge }) => backEdges.has(edge) || from.gridCoord !== null)
}

/**
 * Place child nodes level by level.
 * A child waits until all its parents are placed, so its level is the longest path
 * from the roots. If nothing can be placed that way (odd cycles), the wait is dropped.
 * Multi-pass: iterate until all nodes are placed (handles non-topological node order).
 */
function placeChildNodes(
  graph: AsciiGraph, flow: FlowIndex, alreadyPlaced: number, highestPositionPerLevel: LevelPositions, backEdges: BackEdges,
): void {
  let placedCount = alreadyPlaced
  let strict = true
  while (placedCount < graph.nodes.length) {
    const prevCount = placedCount
    for (const node of graph.nodes) {
      if (node.gridCoord === null) continue  // skip unplaced nodes
      placedCount += placeChildrenOf(graph, flow, node, node.gridCoord, highestPositionPerLevel, backEdges, strict)
    }
    if (placedCount !== prevCount) { strict = true; continue }
    // No progress: relax once, then give up (handles disconnected nodes)
    if (!strict) break
    strict = false
  }
}

/** Place the not yet placed children of `node`. Returns how many were placed. */
function placeChildrenOf(
  graph: AsciiGraph, flow: FlowIndex, node: AsciiNode, gc: GridCoord, highestPositionPerLevel: LevelPositions,
  backEdges: BackEdges, strict: boolean,
): number {
  let placed = 0
  for (const child of getChildren(graph, flow, node)) {
    if (child.gridCoord !== null) continue // already placed
    if (strict && !allParentsPlaced(flow, child, backEdges)) continue

    if (placeBesideRoot(graph, child)) {
      placed++
      continue
    }
    const edgeDir = getEdgeDirection(graph, node, child)
    const parentLevel = edgeDir === 'LR' ? gc.x + graph.block.stride : gc.y + graph.block.stride
    const childLevel = Math.max(parentLevel, getChildLevel(graph, flow, child, edgeDir, backEdges))

    // Position based on direction context
    let highestPosition: number
    if (edgeDir !== graph.config.graphDirection) {
      // Cross-direction: use parent's perpendicular coordinate
      // This keeps children aligned with parent when direction changes
      highestPosition = edgeDir === 'LR' ? gc.y : gc.x
    } else {
      // Same direction: use level tracker
      highestPosition = nextPosition(highestPositionPerLevel, childLevel)
    }

    const requested: GridCoord = edgeDir === 'LR'
      ? { x: childLevel, y: highestPosition }
      : { x: highestPosition, y: childLevel }
    reserveSpotInGrid(graph, graph.nodes[child.index]!, requested, edgeDir)

    // Only update level tracker for same-direction placements
    if (edgeDir === graph.config.graphDirection) {
      advance(graph, highestPositionPerLevel, childLevel, highestPosition)
    }
    placed++
  }
  return placed
}
