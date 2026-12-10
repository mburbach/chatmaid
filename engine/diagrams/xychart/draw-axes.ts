// ============================================================================
// XY chart axes, titles and grid
//
// The left and the bottom axis are drawn the same way for both orientations:
// a line, tick marks and labels. Which marks they carry (values or
// categories) is decided by the orientation.
// ============================================================================

import type { Point } from './orientation.js'
import { type DrawContext, putText, putCentered, charAt } from './draw-context.js'
import { bandCenter, valueIndex } from './layout.js'
import { formatTickValue } from './ticks.js'

/** A label on an axis, at a canvas point, with an optional tick mark. */
interface AxisMark { at: Point; label: string; glyph: string | null }

export function drawTitle(ctx: DrawContext): void {
  ctx.layout.titleLines.forEach((line, i) => putCentered(ctx, i, line))
}

/** Each line centered, from the row below the bottom axis labels. */
export function drawBottomTitle(ctx: DrawContext): void {
  const { bottomTitleLines: lines, bottomTitleTop } = ctx.layout
  lines.forEach((line, i) => putCentered(ctx, bottomTitleTop + i, line))
}

/** Left aligned from column 0, in the rows right above the plot. */
export function drawLeftTitle(ctx: DrawContext): void {
  const { leftTitleLines: lines, plot } = ctx.layout
  lines.forEach((line, i) => putText(ctx, 0, plot.top - lines.length + i, line, 'text'))
}

/** The value ticks that fall inside the plot, as value indices. */
function visibleValueTicks(ctx: DrawContext): { index: number; value: number }[] {
  const ticks = ctx.layout.valueTicks.map(value => ({ value, index: valueIndex(ctx.layout, value) }))
  return ticks.filter(t => t.index >= 0 && t.index < ctx.layout.valueCells)
}

function valueMarks(ctx: DrawContext): AxisMark[] {
  const { orientation: o, charset, layout } = ctx
  return visibleValueTicks(ctx).map(t => ({
    at: o.cell(layout.plot, 0, t.index),
    label: formatTickValue(t.value, layout.valueInterval),
    glyph: o.valueTickMark(charset, t.index),
  }))
}

function categoryMarks(ctx: DrawContext): AxisMark[] {
  const { orientation: o, charset, layout } = ctx
  return layout.categoryLabels.slice(0, layout.dataCount).map((label, i) => ({
    at: o.cell(layout.plot, bandCenter(layout, i), 0),
    label,
    glyph: o.categoryTickMark(charset),
  }))
}

export function drawLeftAxis(ctx: DrawContext): void {
  const { plot } = ctx.layout
  const axisX = plot.left - 1
  for (let y = plot.top; y < plot.top + plot.rows; y++) {
    ctx.canvas.set(axisX, y, ctx.charset.vLine, 'border')
  }
  ctx.canvas.set(axisX, plot.top + plot.rows, ctx.charset.origin, 'border')

  const marks = ctx.orientation.valueOnLeft ? valueMarks(ctx) : categoryMarks(ctx)
  for (const mark of marks) {
    if (mark.glyph) ctx.canvas.set(axisX, mark.at.y, mark.glyph, 'border')
    putText(ctx, Math.max(0, axisX - mark.label.length), mark.at.y, mark.label, 'text')
  }
}

export function drawBottomAxis(ctx: DrawContext): void {
  const { plot } = ctx.layout
  const axisY = plot.top + plot.rows
  for (let x = plot.left; x < plot.left + plot.cols; x++) {
    ctx.canvas.set(x, axisY, ctx.charset.hLine, 'border')
  }

  const marks = ctx.orientation.valueOnLeft ? categoryMarks(ctx) : valueMarks(ctx)
  for (const mark of marks) {
    if (mark.glyph) ctx.canvas.set(mark.at.x, axisY, mark.glyph, 'border')
    const start = mark.at.x - Math.floor(mark.label.length / 2)
    putText(ctx, ctx.orientation.clampBottomLabels ? Math.max(0, start) : start, axisY + 1, mark.label, 'text')
  }
}

/** Subtle grid lines across the plot at the value ticks, only on empty cells. */
export function drawGrid(ctx: DrawContext): void {
  const { layout, orientation: o } = ctx
  for (const { index } of visibleValueTicks(ctx)) {
    for (let along = layout.alongStart; along < layout.alongStart + layout.alongLength; along++) {
      const { x, y } = o.cell(layout.plot, along, index)
      if (charAt(ctx, x, y) === ' ') ctx.canvas.set(x, y, ctx.charset.grid, 'line')
    }
  }
}
