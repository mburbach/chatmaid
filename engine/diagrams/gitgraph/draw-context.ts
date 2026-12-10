// ============================================================================
// GitGraph drawing context
//
// The canvas and character set every draw function needs, the direction of
// the history, and the way of writing a run of text.
// ============================================================================

import type { Role } from '../../core/picture.js'
import { LineCanvas } from '../../core/line-canvas.js'
import type { Charset } from './charset.js'

export interface DrawContext {
  charset: Charset
  canvas: LineCanvas
  /** True when the history runs up: what opens upward in the layout opens downward on screen. */
  flipped: boolean
}

export function createContext(charset: Charset, width: number, height: number, flipped: boolean): DrawContext {
  return { charset, canvas: new LineCanvas(width, height), flipped }
}

/** Write `text` from (x, y) to the right; blanks leave what is there. */
export function putText(ctx: DrawContext, x: number, y: number, text: string, role: Role): void {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== ' ') ctx.canvas.set(x + i, y, text[i]!, role)
  }
}
