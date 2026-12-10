// ============================================================================
// ASCII renderer — node blocks on the grid
//
// A node occupies a square block of grid cells: a main line at each border and
// in the middle, and fine lines between them (see fine-lines.ts). Normally the
// block is 5x5 with one fine line on each side of the middle; a node with
// several self edges needs more (see BlockGeometry). Edges dock on the main
// lines. Neighbouring nodes stand one stride apart. Shared by the normal
// placement and the swimlane placement.
// ============================================================================

import type { AsciiGraph, AsciiNode, GridCoord } from './graph-types.js'
import { gridKey } from './graph-types.js'
import { checkBudget, checkGridCells } from '../../core/budget.js'

/**
 * The measures of a node block, the same for every node of a graph. The
 * block is 2 * fine + 3 lines along each axis: both borders, the middle and
 * `fine` fine lines on each side of the middle. Self edges need a dock each
 * end, so a graph with `n` self edges on one node has `n` fine lines on each side.
 */
export interface BlockGeometry {
  /** Size of a block along each axis, in grid cells. */
  size: number
  /** Offset of the last line of a block, where its far border lies. */
  last: number
  /** Offset of the middle line of a block, where edges dock. */
  middle: number
  /** Distance in grid cells between two nodes (the block plus 1 for spacing). */
  stride: number
  /** Offsets of the three main lines of a block: both borders and the middle. */
  mainLines: readonly number[]
  /** Offsets of the fine lines of a block: the lines between its main lines. */
  fineLines: readonly number[]
}

/** The fine lines a block has on each side of its middle at least: one for the docks before and after the middle. */
const MIN_FINE_PER_SIDE = 1

/** How many fine lines each side of the middle a block needs for `docks` docks along a side. */
export function fineLinesForDocks(docks: number): number {
  return Math.ceil((docks - 1) / 2)
}

/** The measures of a block with `finePerSide` fine lines on each side of the middle. */
export function blockGeometry(finePerSide: number = MIN_FINE_PER_SIDE): BlockGeometry {
  const size = 2 * Math.max(finePerSide, MIN_FINE_PER_SIDE) + 3
  const last = size - 1
  const middle = last / 2
  const mainLines = [0, middle, last]
  return {
    size, last, middle, stride: size + 1, mainLines,
    fineLines: Array.from({ length: size }, (_, offset) => offset).filter(offset => !mainLines.includes(offset)),
  }
}

/** Reserve the blocks of all nodes again at their (new) positions. */
export function rebuildGrid(graph: AsciiGraph): void {
  graph.grid.clear()
  for (const node of graph.nodes) reserveBlock(graph, node, node.gridCoord!)
}

/** Reserve the block of `node` at `at` and remember the position on the node. */
export function reserveBlock(graph: AsciiGraph, node: AsciiNode, at: GridCoord): void {
  checkBudget()
  checkGridCells(graph.grid.size + graph.block.size * graph.block.size)
  for (let dx = 0; dx < graph.block.size; dx++) {
    for (let dy = 0; dy < graph.block.size; dy++) {
      graph.grid.set(gridKey({ x: at.x + dx, y: at.y + dy }), node)
    }
  }
  node.gridCoord = at
}
