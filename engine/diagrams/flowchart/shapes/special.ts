// ============================================================================
// Special shape renderers — subroutine, doublecircle, cylinder, etc.
// ============================================================================
//
// The cylinder and the double circle only differ in their size from a rectangle; their walls come from outline.ts.
// The shapes with an outline of their own are sized in outlined.ts.

import { splitLines } from '../../../core/multiline-draw.js'
import type { ShapeRenderer, ShapeDimensions, ShapeRenderOptions } from './types.js'
import { getBoxDimensions, getBoxAttachmentPoint } from './rectangle.js'
import { outlinedRenderer } from './outlined.js'

// ============================================================================
// Shapes with an outline of their own — see outline.ts
// ============================================================================

/** Subroutine: a rectangle with two inner bars. */
export const subroutineRenderer = outlinedRenderer('subroutine')

/** Flag (asymmetric): a notch on the left. */
export const asymmetricRenderer = outlinedRenderer('asymmetric')

/** Trapezoid, narrow at the top. */
export const trapezoidRenderer = outlinedRenderer('trapezoid')

/** Trapezoid-alt, wide at the top. */
export const trapezoidAltRenderer = outlinedRenderer('trapezoid-alt')

/** Parallelogram leaning right. */
export const parallelogramRenderer = outlinedRenderer('parallelogram')

/** Parallelogram-alt leaning left. */
export const parallelogramAltRenderer = outlinedRenderer('parallelogram-alt')

// ============================================================================
// Double circle — uses corner decorators
// ============================================================================

/**
 * Double circle shape renderer.
 * Uses double circle markers (◎) at corners.
 *
 * Renders as:
 *   ◎─────────◎
 *   │  Label  │
 *   ◎─────────◎
 */
export const doublecircleRenderer: ShapeRenderer = {
  getDimensions: getBoxDimensions,
  getAttachmentPoint: getBoxAttachmentPoint,
}

// ============================================================================
// Cylinder — keeps custom rendering for database appearance
// ============================================================================

/**
 * Cylinder shape renderer — database symbol. As tall as a rectangle: the lid
 * line (see outline.ts) takes the top padding row, the text stays in the middle.
 *   ╭─────╮
 *   ├─────┤
 *   │ DB  │
 *   │     │
 *   ╰─────╯
 */
export const cylinderRenderer: ShapeRenderer = {
  getDimensions: getBoxDimensions,

  getAttachmentPoint: getBoxAttachmentPoint,
}
