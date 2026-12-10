// ============================================================================
// ASCII renderer — line drawing
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/draw.go.
// Straight and L-shaped lines on a layer, in the character set of the
// edge style.
// ============================================================================

import type { DrawingCoord } from '../../core/types.js'
import type { CellLayer } from '../../core/cell-layer.js'
import type { Direction, AsciiEdgeStyle } from './graph-types.js'
import { Up, Down, Left, Right, UpperLeft, UpperRight, LowerLeft, LowerRight, dirEquals } from './graph-types.js'
import { determineDirection } from './edge-routing.js'

/**
 * Line character sets for different edge styles.
 * Only horizontal and vertical characters - no diagonals.
 * All edges use orthogonal Manhattan routing (90° bends only).
 *
 * Unicode dotted: ┄ (horizontal), ┆ (vertical) — U+2504, U+2506
 * Unicode thick:  ━ (horizontal), ┃ (vertical) — U+2501, U+2503
 */
export const LINE_CHARS = {
  solid: {
    h: { unicode: '─', ascii: '-' },
    v: { unicode: '│', ascii: '|' },
  },
  dotted: {
    h: { unicode: '┄', ascii: '.' },
    v: { unicode: '┆', ascii: ':' },
  },
  thick: {
    h: { unicode: '━', ascii: '=' },
    v: { unicode: '┃', ascii: '‖' },
  },
} as const

/** Where a line is drawn: the layer, the characters, and the cells touched so far. */
interface Pen {
  layer: CellLayer
  hChar: string
  vChar: string
  drawn: DrawingCoord[]
}

/** Horizontal run on row `y`, leftwards from `start` down to `end` (both inclusive). */
function runLeft(pen: Pen, y: number, start: number, end: number): void {
  for (let x = start; x >= end; x--) {
    pen.drawn.push({ x, y })
    pen.layer.set(x, y, pen.hChar)
  }
}

/** Horizontal run on row `y`, rightwards from `start` up to `end` (both inclusive). */
function runRight(pen: Pen, y: number, start: number, end: number): void {
  for (let x = start; x <= end; x++) {
    pen.drawn.push({ x, y })
    pen.layer.set(x, y, pen.hChar)
  }
}

/** Vertical run on column `x`, upwards from `start` to `end` (both inclusive). */
function runUp(pen: Pen, x: number, start: number, end: number): void {
  for (let y = start; y >= end; y--) {
    pen.drawn.push({ x, y })
    pen.layer.set(x, y, pen.vChar)
  }
}

/** Vertical run on column `x`, downwards from `start` to `end` (both inclusive). */
function runDown(pen: Pen, x: number, start: number, end: number): void {
  for (let y = start; y <= end; y++) {
    pen.drawn.push({ x, y })
    pen.layer.set(x, y, pen.vChar)
  }
}

/**
 * Draw the line for one direction. Diagonal directions use horizontal-first
 * Manhattan routing: the horizontal segment first, then the vertical one.
 */
function drawDirectedLine(
  pen: Pen, dir: Direction, from: DrawingCoord, to: DrawingCoord,
  offsetFrom: number, offsetTo: number,
): void {
  // Pure vertical and horizontal directions
  if (dirEquals(dir, Up)) return runUp(pen, from.x, from.y - offsetFrom, to.y - offsetTo)
  if (dirEquals(dir, Down)) return runDown(pen, from.x, from.y + offsetFrom, to.y + offsetTo)
  if (dirEquals(dir, Left)) return runLeft(pen, from.y, from.x - offsetFrom, to.x - offsetTo)
  if (dirEquals(dir, Right)) return runRight(pen, from.y, from.x + offsetFrom, to.x + offsetTo)

  // Diagonal directions: horizontal segment (from.x -> to.x), then vertical (from.y -> to.y)
  if (dirEquals(dir, UpperLeft)) {
    runLeft(pen, from.y, from.x - offsetFrom, to.x)
    return runUp(pen, to.x, from.y - 1, to.y - offsetTo)
  }
  if (dirEquals(dir, UpperRight)) {
    runRight(pen, from.y, from.x + offsetFrom, to.x)
    return runUp(pen, to.x, from.y - 1, to.y - offsetTo)
  }
  if (dirEquals(dir, LowerLeft)) {
    runLeft(pen, from.y, from.x - offsetFrom, to.x)
    return runDown(pen, to.x, from.y + 1, to.y + offsetTo)
  }
  if (dirEquals(dir, LowerRight)) {
    // Special case: if x difference is small (1), draw straight vertical at from.x
    // This keeps edges visually aligned with the source node
    if (to.x - from.x <= 1) return runDown(pen, from.x, from.y + offsetFrom, to.y + offsetTo)
    runRight(pen, from.y, from.x + offsetFrom, to.x)
    return runDown(pen, to.x, from.y + 1, to.y + offsetTo)
  }
}

/**
 * Draw a line between two drawing coordinates using orthogonal Manhattan routing.
 * Returns the list of coordinates that were drawn on.
 * offsetFrom/offsetTo control how many cells to skip at the start/end.
 *
 * All lines use 90° bends only - no diagonal lines are produced.
 * For diagonal directions, uses horizontal-first routing (draws horizontal
 * segment, then vertical segment).
 */
export function drawLine(
  layer: CellLayer,
  from: DrawingCoord,
  to: DrawingCoord,
  offsetFrom: number,
  offsetTo: number,
  useAscii: boolean,
  style: AsciiEdgeStyle = 'solid',
): DrawingCoord[] {
  // Select character set based on style (horizontal and vertical only)
  const chars = LINE_CHARS[style]
  const pen: Pen = {
    layer,
    hChar: useAscii ? chars.h.ascii : chars.h.unicode,
    vChar: useAscii ? chars.v.ascii : chars.v.unicode,
    drawn: [],
  }
  drawDirectedLine(pen, determineDirection(from, to), from, to, offsetFrom, offsetTo)
  return pen.drawn
}
