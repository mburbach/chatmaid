// ============================================================================
// GitGraph links
//
// A fork or a merge joins lanes with a horizontal line in one row: the
// anchor lane and the lanes that leave it or join it. Where the line crosses
// another lane it draws a crossing, never a commit: a row that holds a link
// holds no other commit.
// ============================================================================

import type { Role } from '../../core/picture.js'
import { putText, type DrawContext } from './draw-context.js'

/** A lane meeting the link: does it go on above the row, below it? */
export interface Stop {
  x: number
  above: boolean
  below: boolean
  role: Role
}

/** The line between two columns, exclusive: a crossing where a lane stands. */
function drawBetween(ctx: DrawContext, y: number, from: number, to: number, role: Role): void {
  const { hLine, vLine, cross } = ctx.charset
  for (let x = Math.min(from, to) + 1; x < Math.max(from, to); x++) {
    putText(ctx, x, y, ctx.canvas.at(x, y) === vLine ? cross : hLine, role)
  }
}

/** The glyph of a lane meeting the link, from the arms it has. */
function drawStop(ctx: DrawContext, y: number, stop: Stop, left: boolean, right: boolean): void {
  // On screen, "above" is below when the history runs up.
  const up = ctx.flipped ? stop.below : stop.above
  const down = ctx.flipped ? stop.above : stop.below
  putText(ctx, stop.x, y, ctx.charset.joint({ up, down, left, right }), stop.role)
}

/**
 * Link the anchor to the other stops in row `y`. A commit symbol drawn later
 * replaces the glyph at the anchor.
 */
export function drawLink(ctx: DrawContext, y: number, anchor: Stop, others: Stop[]): void {
  for (const stop of others) drawBetween(ctx, y, anchor.x, stop.x, stop.role)
  const xs = [anchor, ...others].map(stop => stop.x)
  const [min, max] = [Math.min(...xs), Math.max(...xs)]
  for (const stop of [anchor, ...others]) drawStop(ctx, y, stop, stop.x > min, stop.x < max)
}
