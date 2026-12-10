// ============================================================================
// Class diagram boxes
//
// Draws every class as a multi-compartment box at its placed position.
// ============================================================================

import { drawMultiBox, classifyBoxChar } from '../../core/multi-box.js'
import type { DrawContext } from './draw-context.js'

export function drawClassBoxes(ctx: DrawContext): void {
  const { canvas, layout, useAscii } = ctx
  for (const p of layout.placed.values()) {
    const boxCanvas = drawMultiBox(p.sections, useAscii)
    // Copy box onto main canvas at (p.x, p.y) with role tracking
    for (let bx = 0; bx < boxCanvas.length; bx++) {
      for (let by = 0; by < boxCanvas[0]!.length; by++) {
        const ch = boxCanvas[bx]![by]!
        if (ch === ' ') continue
        const cx = p.x + bx
        const cy = p.y + by
        if (cx < layout.width && cy < layout.height) {
          canvas.set(cx, cy, ch, classifyBoxChar(ch))
        }
      }
    }
  }
}
