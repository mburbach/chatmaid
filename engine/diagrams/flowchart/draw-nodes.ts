// ============================================================================
// ASCII renderer — node boxes
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/draw.go.
// Renders a node as a box sized by the grid cell it occupies, and finds the
// point where an edge attaches to that box.
// ============================================================================

import type { Canvas, DrawingCoord } from '../../core/types.js'
import type { Direction, AsciiGraph, AsciiNode } from './graph-types.js'
import { mkCanvas } from '../../core/canvas.js'
import { splitLines } from '../../core/multiline-draw.js'
import { boxShape, getShapeAttachmentPoint } from './shapes/index.js'
import { boxOutline, labelCenter, labelStartRow, lineStartColumn, mirrorOutline, slantOf, type BoxOutline, type MirrorAxis } from './shapes/outline.js'
import { choiceSymbol } from './shapes/state.js'
import { isHook } from './frame-hooks.js'
import { isBarState, isCompactState } from './compact-state.js'
import { boxTrim } from './box-trim.js'
import { gridToDrawingCoord } from './grid-coords.js'

/** Size of the box a node is drawn with: the grid columns and rows from its border up to its far border, less what its unused lanes take (see box-trim.ts). */
function nodeBoxSize(graph: AsciiGraph, node: AsciiNode): { w: number, h: number } {
  const gc = node.gridCoord!

  // Width spans the border, the content column and the fine columns beside it
  let w = 0
  for (let i = 0; i < graph.block.last; i++) {
    w += graph.columnWidth.get(gc.x + i) ?? 0
  }
  // Height spans the border, the content row and the fine rows beside it
  let h = 0
  for (let i = 0; i < graph.block.last; i++) {
    h += graph.rowHeight.get(gc.y + i) ?? 0
  }
  const trim = boxTrim(graph, node)
  return { w: w - trim.left - trim.right, h: h - trim.top - trim.bottom }
}

/** The pseudo-states of a state diagram are symmetric and are mirrored with the picture (see direction-flip.ts). */
function isPseudoState(node: AsciiNode): boolean {
  return isCompactState(node)
}

/** The outline of the box of a node, mirrored along `mirror` if it is. */
function outlineOf(graph: AsciiGraph, node: AsciiNode, mirror: MirrorAxis | null): BoxOutline {
  const { w, h } = nodeBoxSize(graph, node)
  const slant = slantOf(node.shape, boxShape(graph, node).height)
  const outline = boxOutline(node.shape, w + 1, h + 1, slant, graph.config.useAscii)
  return mirror ? mirrorOutline(outline, mirror) : outline
}

/**
 * The outline of the box of a node as it is drawn on the graph: its walls, from
 * the shape and the size of the box the grid gives it. While a graph that becomes RL or BT is
 * drawn, the box is mirrored (see mirrorOutline); the state marks are symmetric and not.
 */
export function nodeOutline(graph: AsciiGraph, node: AsciiNode): BoxOutline {
  return outlineOf(graph, node, isPseudoState(node) ? null : graph.config.mirror)
}

/** The outline of the box of a node as it ends up in the picture, whatever the direction (see direction-flip.ts). */
export function trueOutline(graph: AsciiGraph, node: AsciiNode): BoxOutline {
  return outlineOf(graph, node, null)
}

/** Draw the fill lines, bars and walls of the outline; the walls come last, so they win where they meet a fill. */
function drawOutline(box: Canvas, outline: BoxOutline): void {
  outline.rows.forEach((row, y) => {
    if (row.fill !== undefined) {
      for (let x = row.left.x + 1; x < row.right.x; x++) box[x]![y] = row.fill
    }
    for (const bar of row.bars) box[bar.x]![y] = bar.char
    box[row.left.x]![y] = row.left.char
    box[row.right.x]![y] = row.right.char
  })
}

/** Center the multi-line display label on column `centerX` of a box of height h. */
function drawNodeLabel(box: Canvas, label: string, centerX: number, h: number): void {
  const lines = splitLines(label)
  const startY = labelStartRow(h + 1, lines.length)

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const textX = lineStartColumn(centerX, line.length)
    for (let j = 0; j < line.length; j++) {
      if (textX + j >= 0 && textX + j < box.length && startY + i >= 0 && startY + i < box[0]!.length) {
        box[textX + j]![startY + i] = line[j]!
      }
    }
  }
}

/**
 * Draw a node box with centered label text.
 * Returns a standalone canvas containing just the box.
 *
 * All shapes use grid-determined dimensions to fill their allocated space.
 * This ensures consistent sizing when multiple nodes share a column, and
 * eliminates gaps between nodes and subgraph borders. The walls come from the
 * outline of the shape (see shapes/outline.ts): the shapes with straight walls
 * are rectangles with distinctive corner characters, the others have slanted
 * walls, bars or a lid.
 */
export function drawBox(node: AsciiNode, graph: AsciiGraph): Canvas {
  return drawBoxWith(node, graph, nodeOutline(graph, node))
}

/** Draw the box of a node in its true form, as it ends up in the picture (see direction-flip.ts). */
export function drawTrueBox(node: AsciiNode, graph: AsciiGraph): Canvas {
  return drawBoxWith(node, graph, trueOutline(graph, node))
}

/** The text in the box: a choice shows its symbol instead of its name. */
function shownLabel(node: AsciiNode, graph: AsciiGraph): string {
  return node.shape === 'state-choice' ? choiceSymbol(graph.config.useAscii) : node.displayLabel
}

function drawBoxWith(node: AsciiNode, graph: AsciiGraph, outline: BoxOutline): Canvas {
  const { w, h } = nodeBoxSize(graph, node)
  const box = mkCanvas(w, h)
  if (node.shape === 'blank' || isHook(node) || isBarState(node)) return box
  drawOutline(box, outline)
  drawNodeLabel(box, shownLabel(node, graph), labelCenter(outline), h)
  return box
}

/** Where the box of the node is drawn: the corner of its grid cell, moved in by the lanes it does not use (see box-trim.ts). */
export function boxOrigin(graph: AsciiGraph, node: AsciiNode): DrawingCoord {
  const corner = gridToDrawingCoord(graph, node.gridCoord!)
  const trim = boxTrim(graph, node)
  return { x: corner.x + trim.left, y: corner.y + trim.top }
}

/**
 * Get the drawing coordinate where an edge attaches to a node's border.
 * Uses grid-allocated dimensions so attachment points align with the actual
 * drawn box (which may be wider/taller than the intrinsic shape dimensions
 * when sharing a column/row with a larger node).
 */
export function getNodeAttachmentPoint(
  graph: AsciiGraph,
  node: AsciiNode,
  dir: Direction,
): DrawingCoord {
  // Actual drawn dimensions from the grid (matching drawBox)
  const { w, h } = nodeBoxSize(graph, node)

  // Build dimensions matching the actual drawn box size
  const gridDimensions = {
    width: w + 1,
    height: h + 1,
    labelArea: { x: 0, y: 0, width: 0, height: 0 },
    gridColumns: [0, 0, 0] as [number, number, number],
    gridRows: [0, 0, 0] as [number, number, number],
  }

  const baseCoord = node.drawingCoord!
  return getShapeAttachmentPoint(node.shape, dir, gridDimensions, baseCoord)
}
