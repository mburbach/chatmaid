// ============================================================================
// ASCII renderer — grid coordinates
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/graph.go.
// Conversion of logical grid coordinates to character-level drawing
// coordinates.
// ============================================================================

import type { DrawingCoord } from '../../core/types.js'
import type { GridCoord, AsciiGraph } from './graph-types.js'
import type { FineLineKind } from './fine-lines.js'

/** Where the leg of a self edge stands in its column or row: as without a label, one cell in. */
const LEG_OFFSET = 1

/**
 * Where a line lies in its column or row of `size` characters: in the
 * middle. A fine line after the middle of its block keeps to its first half,
 * so a line there stays a blank away from the far border of the box.
 */
export function offsetInLine(size: number, kind: FineLineKind | undefined, leg = false): number {
  // The leg of a self edge stays next to the box; its label stands right of it, in the rest of the column
  if (leg) return Math.min(LEG_OFFSET, Math.max(0, size - 1))
  return kind === 'after' && size > 0 ? Math.ceil(size / 2) - 1 : Math.floor(size / 2)
}

/** Where the column (`x`) or row (`y`) with the index `line` starts: the sum of the sizes of the ones before it. */
export function lineStart(graph: AsciiGraph, axis: 'x' | 'y', line: number): number {
  const sizes = axis === 'x' ? graph.columnWidth : graph.rowHeight
  let start = 0
  for (let before = 0; before < line; before++) start += sizes.get(before) ?? 0
  return start
}

/**
 * Convert a grid coordinate to a drawing (character) coordinate.
 * Sums column widths up to the target column, and row heights up to the target row,
 * then centers within the cell.
 */
export function gridToDrawingCoord(
  graph: AsciiGraph,
  target: GridCoord,
): DrawingCoord {
  const colW = graph.columnWidth.get(target.x) ?? 0
  const rowH = graph.rowHeight.get(target.y) ?? 0
  return {
    x: lineStart(graph, 'x', target.x) + offsetInLine(colW, graph.fineLines.columns.kindOf(target.x), graph.fineLines.columns.isLeg(target.x)),
    y: lineStart(graph, 'y', target.y) + rowOffset(graph, target.y, rowH),
  }
}

/** Where a line lies in its row: in the middle, but in the last character row under the title lines of a frame. */
function rowOffset(graph: AsciiGraph, row: number, height: number): number {
  if (graph.frames.isTitleRow(row)) return Math.max(0, height - 1)
  return offsetInLine(height, graph.fineLines.rows.kindOf(row), graph.fineLines.rows.isLeg(row))
}

/** Convert a path of grid coords to drawing coords. */
export function lineToDrawing(graph: AsciiGraph, line: GridCoord[]): DrawingCoord[] {
  return line.map(c => gridToDrawingCoord(graph, c))
}
