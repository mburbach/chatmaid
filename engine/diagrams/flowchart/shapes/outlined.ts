// ============================================================================
// Outlined shapes — the shapes whose walls are not the edge of the box
//
// Parallelogram, trapezoid, hexagon, flag and subroutine are wider than a
// rectangle with the same text: the slant (or the bars) needs columns of its
// own, and a wide line of the text must still clear the wall of its own row.
// The size comes from here, the walls from outline.ts, which draws them.
// ============================================================================

import type { AsciiNodeShape } from '../graph-types.js'
import { splitLines } from '../../../core/multiline-draw.js'
import type { ShapeRenderer, ShapeDimensions, ShapeRenderOptions } from './types.js'
import { getBoxDimensions, getBoxAttachmentPoint } from './rectangle.js'
import { boxOutline, extraColumns, isInsideEdge, labelFits, outerColumns, slantOf } from './outline.js'
import { middleDockOffset } from './dock-geometry.js'

/**
 * Rows a box may be taller than its shape and still have its label inside
 * the walls: the grid gives a box the height of the tallest box in its row,
 * which moves the rows of the text and the walls against each other.
 */
const EXTRA_ROWS_CHECKED = 4

/** Blanks the middle dock of a parallelogram keeps from the corners of its top and bottom edge. */
const DOCK_CLEARANCE = 2

/** The heights a box of this shape may get, from its own. */
function heightsFrom(own: number): number[] {
  return Array.from({ length: EXTRA_ROWS_CHECKED + 1 }, (_, i) => own + i)
}

/** Everything the width of the text column depends on. */
interface Sizing {
  shape: AsciiNodeShape
  slant: number
  left: number
  ownHeight: number
  lineLengths: number[]
}

/** Whether a text column of this width keeps every line of the label clear of its walls, in a box of the shape's own height and in taller ones. */
function labelFitsInner(sizing: Sizing, inner: number): boolean {
  const width = sizing.left + inner + 1
  return heightsFrom(sizing.ownHeight).every(height =>
    labelFits(boxOutline(sizing.shape, width, height, sizing.slant, false), sizing.lineLengths))
}

/**
 * Whether the middle dock of a parallelogram stands clear of the corners of both
 * its top edge (which starts `slant` columns right of the bottom edge) and its bottom edge.
 */
function dockClearsCorners(sizing: Sizing, inner: number): boolean {
  if (sizing.shape !== 'parallelogram' && sizing.shape !== 'parallelogram-alt') return true
  const outline = boxOutline(sizing.shape, sizing.left + inner + 1, sizing.ownHeight, sizing.slant, false)
  const dock = middleDockOffset(sizing.left, inner)
  return (['top', 'bottom'] as const).every(edge =>
    isInsideEdge(outline, edge, dock - DOCK_CLEARANCE) && isInsideEdge(outline, edge, dock + DOCK_CLEARANCE))
}

/** The narrowest text column that holds the label: at least the text and its padding, and what the walls and docks need. */
function innerWidth(sizing: Sizing, wanted: number): number {
  let inner = wanted
  while (!labelFitsInner(sizing, inner) || !dockClearsCorners(sizing, inner)) inner++
  return inner
}

/** Dimensions of a shape with an outline: those of a rectangle, the left outer column widened by what the outline needs. */
export function outlinedDimensions(shape: AsciiNodeShape, label: string, options: ShapeRenderOptions): ShapeDimensions {
  const base = getBoxDimensions(label, options)
  const slant = slantOf(shape, base.height)
  const [left, right] = outerColumns(shape, slant)
  const sizing = { shape, slant, left, ownHeight: base.height, lineLengths: splitLines(label).map(line => line.length) }
  const inner = innerWidth(sizing, base.gridColumns[1])
  return {
    ...base,
    width: left + inner + 1,
    labelArea: { ...base.labelArea, x: base.labelArea.x + extraColumns(shape, slant) },
    gridColumns: [left, inner, right],
  }
}

/** The renderer of a shape with an outline; the box is drawn from its outline (see draw-nodes.ts). */
export function outlinedRenderer(shape: AsciiNodeShape): ShapeRenderer {
  return {
    getDimensions: (label, options) => outlinedDimensions(shape, label, options),
    getAttachmentPoint: getBoxAttachmentPoint,
  }
}
