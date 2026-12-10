// ============================================================================
// Timeline drawing context
//
// The canvas and character set every draw function needs, with the two ways
// of writing on it: a character and a run of text.
// ============================================================================

import type { Role } from '../../core/picture.js'
import { LineCanvas } from '../../core/line-canvas.js'
import type { Charset } from './charset.js'

export interface DrawContext {
  charset: Charset
  canvas: LineCanvas
}

export function createContext(charset: Charset, width: number, height: number): DrawContext {
  return { charset, canvas: new LineCanvas(width, height) }
}

/** Write `text` from (x, y) to the right; what falls outside the canvas is dropped. */
export function putText(ctx: DrawContext, x: number, y: number, text: string, role: Role): void {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== ' ') ctx.canvas.set(x + i, y, text[i]!, role)
  }
}

/** Write each line of `lines` under the other, starting at (x, y). */
export function putLines(ctx: DrawContext, x: number, y: number, lines: readonly string[], role: Role): void {
  lines.forEach((line, i) => putText(ctx, x, y + i, line, role))
}

/** Write `text` centered on the full width of the canvas. */
export function putCentered(ctx: DrawContext, width: number, y: number, text: string): void {
  putText(ctx, Math.max(0, Math.floor((width - text.length) / 2)), y, text, 'text')
}
