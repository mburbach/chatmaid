// ============================================================================
// Class diagram lines with ports of their own
//
// A labeled line that would share both vertical pieces with other lines, and
// every line of a pair (see ports.ts), runs from its own port on the upper
// box, sideways in an own row above the shared bend row, and through the bend
// row into its own port on the lower box. Where it meets other lines it
// crosses them. The label stands on the piece at the upper box and replaces
// the line in those rows. A line that runs straight has no sideways piece.
// ============================================================================

import { splitLines } from '../../core/multiline-draw.js'
import type { DrawContext } from './draw-context.js'
import { drawDownMarkers, drawUpMarkers, type DrawnRoute, type Route, type RouteShape } from './route.js'

/** Row of the sideways piece: the own rows lie directly above the bend row. */
function ownRow(r: Route): number {
  const { slot, count } = r.own!
  return r.bendY! - count + slot
}

/** Port column and box edge row at the end of the line on the upper box (its bottom) and on the lower one (its top). */
function endsOf(r: Route, down: boolean): { upper: { x: number; y: number }; lower: { x: number; y: number } } {
  return down
    ? { upper: { x: r.fromCX, y: r.fromBY }, lower: { x: r.toCX, y: r.toTY } }
    : { upper: { x: r.toCX, y: r.toBY }, lower: { x: r.fromCX, y: r.fromP.y } }
}

/** From the upper port down, sideways in the own row, down to the lower port. Runs either way between the boxes. */
export function drawOwnRoute(ctx: DrawContext, r: Route): RouteShape {
  const { canvas, useAscii } = ctx
  const down = r.fromBY < r.toTY
  const { upper, lower } = endsOf(r, down)
  const row = ownRow(r)
  for (let y = upper.y + 1; y < row; y++) canvas.set(upper.x, y, r.lineV, 'line')
  if (upper.x === lower.x) canvas.set(upper.x, row, r.lineV, 'line')
  else for (let x = Math.min(upper.x, lower.x); x <= Math.max(upper.x, lower.x); x++) canvas.set(x, row, r.lineH, 'line')
  for (let y = row + 1; y < lower.y; y++) canvas.set(lower.x, y, r.lineV, 'line')
  if (!useAscii && upper.x !== lower.x) {
    canvas.set(upper.x, row, upper.x < lower.x ? '└' : '┘', 'corner')
    canvas.set(lower.x, row, upper.x < lower.x ? '┐' : '┌', 'corner')
  }
  if (down) drawDownMarkers(ctx, r)
  else drawUpMarkers(ctx, r)
  const upperPiece = { x: upper.x, lo: upper.y + 1, hi: row - 1 }
  const lowerPiece = { x: lower.x, lo: row + 1, hi: lower.y - 2 }
  return {
    sourcePiece: down ? upperPiece : lowerPiece,
    targetPiece: down ? lowerPiece : upperPiece,
    bendY: row,
    spanFrom: r.fromCX,
    spanTo: r.toCX,
  }
}

/** The label starts on the line's own column, one line row below the upper box. */
export function drawOwnLabel(ctx: DrawContext, d: DrawnRoute): void {
  const { shape, route } = d
  const piece = route.fromBY < route.toTY ? shape!.sourcePiece : shape!.targetPiece
  splitLines(route.rel.label!).forEach((line, i) => {
    ctx.canvas.grow(piece.x + line.length, piece.lo + i + 2)
    for (let k = 0; k < line.length; k++) ctx.canvas.set(piece.x + k, piece.lo + 1 + i, line[k]!, 'text')
  })
}
