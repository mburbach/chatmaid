// ============================================================================
// Sequence diagram drawing context
//
// What every draw function needs, in one object, plus the two shapes shared
// by actor boxes, notes and blocks: a bordered frame and a run of text.
// ============================================================================

import type { Role } from '../../core/picture.js'
import type { LineCanvas } from '../../core/line-canvas.js'
import type { SequenceDiagram } from './types.js'
import type { SequenceLayout } from './layout.js'
import type { Charset } from './charset.js'

export interface DrawContext {
  diagram: SequenceDiagram
  layout: SequenceLayout
  charset: Charset
  canvas: LineCanvas
}

/** Write `text` from (x, y) to the right, dropping characters at x >= limit. */
export function putText(ctx: DrawContext, x: number, y: number, text: string, role: Role, limit = Infinity): void {
  for (let i = 0; i < text.length && x + i < limit; i++) {
    ctx.canvas.set(x + i, y, text[i]!, role)
  }
}

/** Draw a rectangle outline with its corners at (left, top) and (right, bottom). */
export function drawFrame(ctx: DrawContext, left: number, top: number, right: number, bottom: number, role: Role): void {
  const { canvas, charset: cs } = ctx
  canvas.set(left, top, cs.tl, role)
  for (let x = left + 1; x < right; x++) canvas.set(x, top, cs.h, role)
  canvas.set(right, top, cs.tr, role)
  for (let y = top + 1; y < bottom; y++) {
    canvas.set(left, y, cs.v, role)
    canvas.set(right, y, cs.v, role)
  }
  canvas.set(left, bottom, cs.bl, role)
  for (let x = left + 1; x < right; x++) canvas.set(x, bottom, cs.h, role)
  canvas.set(right, bottom, cs.br, role)
}
