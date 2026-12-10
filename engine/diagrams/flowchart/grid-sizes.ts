// ============================================================================
// ASCII renderer — column widths and row heights
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/graph.go + cmd/mapping_node.go.
// Every node occupies a block of grid cells (see grid-block.ts); this sets how wide and high
// each column and row has to be.
// ============================================================================

import type { GridCoord, AsciiGraph, AsciiNode } from './graph-types.js'
import type { FineLineKind } from './fine-lines.js'
import { boxShape } from './shapes/index.js'
import { checkBudget } from '../../core/budget.js'
import { hasSelfEdge } from './self-loops.js'
import type { SizeKind, SizeRequests } from './grid-size-requests.js'

/** Kind of the fine line at `offset` in its block, and the offset of the other one. */
function fineLineOf(graph: AsciiGraph, offset: number): { kind: FineLineKind; partner: number } {
  return { kind: offset < graph.block.middle ? 'before' : 'after', partner: graph.block.last - offset }
}

/** Make the fine columns of the block at `at` known as such and give them no width. */
export function sizeFineColumns(graph: AsciiGraph, requests: SizeRequests, at: GridCoord, asker: SizeKind): void {
  for (const offset of graph.block.fineLines) {
    const { kind, partner } = fineLineOf(graph, offset)
    graph.fineLines.columns.add(at.x + offset, kind, at.x + partner)
    requests.request('x', at.x + offset, 0, asker)
  }
}

/** Make the fine rows of the block at `at` known as such and give them no height. */
export function sizeFineRows(graph: AsciiGraph, requests: SizeRequests, at: GridCoord, asker: SizeKind): void {
  for (const offset of graph.block.fineLines) {
    const { kind, partner } = fineLineOf(graph, offset)
    graph.fineLines.rows.add(at.y + offset, kind, at.y + partner)
    requests.request('y', at.y + offset, 0, asker)
  }
}

/**
 * Request column widths and row heights for a node's grid block.
 * The shape gives three sizes (border, content, border) per axis; they go to
 * the three main lines of the block. The fine lines in between stay empty.
 * Uses shape-aware dimensions to properly size non-rectangular shapes.
 */
export function requestBoxSize(graph: AsciiGraph, requests: SizeRequests, node: AsciiNode): void {
  const gc = node.gridCoord!

  // Get shape-aware dimensions
  const shapeDims = boxShape(graph, node)

  // Use shape-provided grid dimensions on the main lines, nothing on the fine ones
  sizeFineColumns(graph, requests, gc, 'box')
  sizeFineRows(graph, requests, gc, 'box')
  shapeDims.gridColumns.forEach((width, idx) => requests.request('x', gc.x + graph.block.mainLines[idx]!, width, 'box'))
  const rows = loopsAcrossRows(graph, node) ? withSlimMiddle(shapeDims.gridRows) : shapeDims.gridRows
  rows.forEach((height, idx) => requests.request('y', gc.y + graph.block.mainLines[idx]!, height, 'box'))

  // Padding column/row before the node (spacing between nodes)
  // The gap before the block: the line before it, past the frame lines of its subgraphs
  const gapX = graph.frames.gapBefore('x', gc.x)
  const gapY = graph.frames.gapBefore('y', gc.y)
  if (gapX >= 0) requests.request('x', gapX, graph.config.paddingX, 'box')
  if (gapY >= 0) requests.request('y', gapY, graph.config.paddingY, 'box')
}

/** Whether a node on the rows of the node has self edges beside it, on dock rows (all graphs but LR). */
function loopsAcrossRows(graph: AsciiGraph, node: AsciiNode): boolean {
  if (graph.config.graphDirection === 'LR') return false
  checkBudget()
  return graph.nodes.some(other => other.gridCoord!.y === node.gridCoord!.y && hasSelfEdge(graph, other))
}

/**
 * The middle row of the nodes on rows with loops asks for one row at most,
 * whatever the height of its text. The blank rows of the boxes come from the
 * dock rows beside it, which the loops use (see self-loops.ts), and a text of
 * several rows runs over them: the brackets then stand evenly around the
 * text row.
 */
function withSlimMiddle(rows: [number, number, number]): [number, number, number] {
  return [rows[0], Math.min(rows[1], 1), rows[2]]
}

/** Ask for a default size for every cell along an edge path that has no size yet. */
export function requestPathSizes(graph: AsciiGraph, requests: SizeRequests, path: GridCoord[]): void {
  for (const c of path) {
    requests.requestIfUnsized('x', c.x, Math.floor(graph.config.paddingX / 2), 'path')
    requests.requestIfUnsized('y', c.y, Math.floor(graph.config.paddingY / 2), 'path')
  }
}
