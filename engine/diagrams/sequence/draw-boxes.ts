// ============================================================================
// Sequence diagram box frames
//
// Draws the frames of `box` groups around their header boxes. The frame lies
// one row above and below the header boxes; its lower edge crosses the lifelines.
// ============================================================================

import type { BoxFrame } from './box-layout.js'
import { putText, drawFrame, type DrawContext } from './draw-context.js'

export function drawBoxFrames(ctx: DrawContext): void {
  const { layout } = ctx
  const top = layout.headY - 1
  const bottom = layout.headY + layout.boxHeight
  for (const frame of layout.boxFrames) {
    drawFrame(ctx, frame.left, top, frame.right, bottom, 'border')
    // The frame sides stand right next to the outer header boxes.
    putText(ctx, frame.left + 1, top, frame.title, 'text')
    crossLifelines(ctx, frame, bottom)
  }
}

/** The lower edge meets the lifelines of the actors inside the frame, except created actors, whose box stands further down. */
function crossLifelines(ctx: DrawContext, frame: BoxFrame, y: number): void {
  const { layout, charset, canvas } = ctx
  for (let i = frame.first; i <= frame.last; i++) {
    if (layout.actorSpans[i]!.boxY === layout.headY) canvas.set(layout.lifelineX[i]!, y, charset.cross, 'junction')
  }
}
