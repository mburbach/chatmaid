// ============================================================================
// Sequence diagram blocks
//
// Draws the frames of loop/alt/opt/par/... blocks with their titles and
// dividers.
// ============================================================================

import type { Role } from '../../core/picture.js'
import { blockTitleLines, dividerLines } from './block-layout.js'
import { putText, drawFrame, type DrawContext } from './draw-context.js'

/** Outer blocks first, so inner borders stay intact. */
export function drawBlocks(ctx: DrawContext): void {
  const { diagram, layout } = ctx
  const order = diagram.blocks.map((_, b) => b).sort((x, y) => layout.nesting.depth[x]! - layout.nesting.depth[y]!)
  for (const b of order) drawBlock(ctx, b)
}

function drawBlock(ctx: DrawContext, b: number): void {
  const { diagram, layout } = ctx
  const block = diagram.blocks[b]!
  const top = layout.rows.topY[b]
  const bottom = layout.rows.bottomY[b]
  if (top === undefined || bottom === undefined) return

  const left = layout.extent.left[b]!
  const right = Math.min(layout.width - 1, layout.extent.right[b]!)
  // Frame and title in the color of the block, dividers (else, and) in
  // their own role for the same slot.
  const role: Role = `block-${layout.nesting.slot[b]!}`

  drawFrame(ctx, left, top, right, bottom, role)
  // Block title over the top border, further lines in rows below it
  blockTitleLines(block).forEach((line, i) => putText(ctx, left + 1, top + i, line, role, right))
  block.dividers.forEach((divider, d) => {
    const y = layout.rows.dividerY[b]![d]
    if (y !== undefined) drawDivider(ctx, b, divider.label, y, left, right)
  })
}

function drawDivider(ctx: DrawContext, b: number, label: string, y: number, left: number, right: number): void {
  const { canvas, charset: cs, layout } = ctx
  const role: Role = `block-${layout.nesting.slot[b]!}`
  const divRole: Role = `divider-${layout.nesting.slot[b]!}`
  canvas.set(left, y, cs.jl, role)
  for (let x = left + 1; x < right; x++) canvas.set(x, y, cs.dividerLine, divRole)
  canvas.set(right, y, cs.jr, role)
  dividerLines(label).forEach((line, i) => putText(ctx, left + 1, y + i, line, divRole, right))
}
