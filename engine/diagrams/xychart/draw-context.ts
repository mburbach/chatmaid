// ============================================================================
// XY chart drawing context
//
// What every draw function needs, in one object, plus the ways of
// putting something on the canvas: a character at a canvas cell, a character
// at a (along, value) position, the same but only inside the plot, and a run
// of text. Bars and lines must use putInPlot.
// ============================================================================

import type { Role } from '../../core/picture.js'
import { LineCanvas } from '../../core/line-canvas.js'
import type { XYChart } from './types.js'
import type { Orientation } from './orientation.js'
import type { Charset } from './charset.js'
import type { Layout } from './layout.js'

export interface DrawContext {
  chart: XYChart
  orientation: Orientation
  charset: Charset
  layout: Layout
  canvas: LineCanvas
}

export function createContext(chart: XYChart, orientation: Orientation, charset: Charset, layout: Layout): DrawContext {
  return { chart, orientation, charset, layout, canvas: new LineCanvas(layout.width, layout.height) }
}

/** The character at a canvas cell; a space outside the canvas. */
export function charAt(ctx: DrawContext, x: number, y: number): string {
  return ctx.canvas.at(x, y) ?? ' '
}

/** Put a character at a position along the category axis and a value index. */
export function putAt(ctx: DrawContext, along: number, value: number, ch: string, role: Role): void {
  const { x, y } = ctx.orientation.cell(ctx.layout.plot, along, value)
  ctx.canvas.set(x, y, ch, role)
}

/**
 * Put a character at a position along the category axis and a value index,
 * but only inside the plot. Bars and lines both go through here, so nothing
 * drawn from them lands outside the plot, along either axis.
 */
export function putInPlot(ctx: DrawContext, along: number, value: number, ch: string, role: Role): void {
  const { layout } = ctx
  if (along < layout.alongStart || along >= layout.alongStart + layout.alongLength) return
  if (value < 0 || value >= layout.valueCells) return
  putAt(ctx, along, value, ch, role)
}

/** Write `text` from (x, y) to the right; what falls outside the canvas is dropped. */
export function putText(ctx: DrawContext, x: number, y: number, text: string, role: Role): void {
  for (let i = 0; i < text.length; i++) {
    ctx.canvas.set(x + i, y, text[i]!, role)
  }
}

/** Write `text` centered on the full width of the canvas. */
export function putCentered(ctx: DrawContext, y: number, text: string): void {
  putText(ctx, Math.floor(ctx.layout.width / 2 - text.length / 2), y, text, 'text')
}
