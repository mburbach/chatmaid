// ============================================================================
// Corner character lookup table for shape rendering
// ============================================================================
//
// The shapes with straight walls (see outline.ts) are drawn as rectangles with
// distinctive corner characters to indicate the shape. The shapes with slanted
// walls, bars or a lid have their own outline and no corners here; they fall
// back to the rectangle.

import type { AsciiNodeShape } from '../graph-types.js'

/**
 * Corner characters for a shape in both Unicode and ASCII modes.
 */
export interface CornerChars {
  /** Top-left corner */
  tl: string
  /** Top-right corner */
  tr: string
  /** Bottom-left corner */
  bl: string
  /** Bottom-right corner */
  br: string
}

/**
 * Shape corner configuration with both Unicode and ASCII variants.
 */
interface ShapeCorners {
  unicode: CornerChars
  ascii: CornerChars
}

/**
 * Corner character lookup table for the shapes with straight walls.
 *
 * Design principles:
 * - Corner characters indicate shape semantics
 * - ASCII fallbacks use available punctuation
 */
const SHAPE_CORNERS: Partial<Record<AsciiNodeShape, ShapeCorners>> = {
  // Standard rectangular shapes
  rectangle: {
    unicode: { tl: '┌', tr: '┐', bl: '└', br: '┘' },
    ascii: { tl: '+', tr: '+', bl: '+', br: '+' },
  },
  rounded: {
    unicode: { tl: '╭', tr: '╮', bl: '╰', br: '╯' },
    ascii: { tl: '.', tr: '.', bl: "'", br: "'" },
  },

  // Circular shapes - use circle markers at corners
  circle: {
    unicode: { tl: '◯', tr: '◯', bl: '◯', br: '◯' },
    ascii: { tl: 'o', tr: 'o', bl: 'o', br: 'o' },
  },
  doublecircle: {
    unicode: { tl: '◎', tr: '◎', bl: '◎', br: '◎' },
    ascii: { tl: '@', tr: '@', bl: '@', br: '@' },
  },

  // Diamond - decision nodes
  diamond: {
    unicode: { tl: '◇', tr: '◇', bl: '◇', br: '◇' },
    ascii: { tl: '<', tr: '>', bl: '<', br: '>' },
  },

  // Stadium/pill shape
  stadium: {
    unicode: { tl: '(', tr: ')', bl: '(', br: ')' },
    ascii: { tl: '(', tr: ')', bl: '(', br: ')' },
  },

  // State choice: the rounded box of the start state, docking like a plain box
  'state-choice': {
    unicode: { tl: '╭', tr: '╮', bl: '╰', br: '╯' },
    ascii: { tl: '.', tr: '.', bl: '\'', br: '\'' },
  },

  // State diagram pseudostates (special handling, not corner-based)
  'state-start': {
    unicode: { tl: '●', tr: '●', bl: '●', br: '●' },
    ascii: { tl: '*', tr: '*', bl: '*', br: '*' },
  },
  'state-end': {
    unicode: { tl: '◉', tr: '◉', bl: '◉', br: '◉' },
    ascii: { tl: '@', tr: '@', bl: '@', br: '@' },
  },
}

/**
 * Get corner characters for a shape type; a shape without an entry has those of the rectangle.
 */
export function getCorners(shape: AsciiNodeShape, useAscii: boolean): CornerChars {
  const corners = SHAPE_CORNERS[shape] ?? SHAPE_CORNERS.rectangle!
  return useAscii ? corners.ascii : corners.unicode
}
