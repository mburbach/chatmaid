// ============================================================================
// XY chart lines
//
// Staircase routing: each data point sits on a flat segment along the
// category axis; between two points with different values the line steps to
// the new value at the midpoint, with rounded corners (╭╮╰╯). A vertical
// chart runs flat segments as ─ and steps as │, a horizontal chart the other
// way round (see orientation.ts).
// ============================================================================

import type { Role } from '../../core/picture.js'
import { type DrawContext, putInPlot } from './draw-context.js'
import { bandCenter, valueIndex } from './layout.js'
import { checkBudget } from '../../core/budget.js'
import { seriesOfType, seriesRole } from './series.js'

interface LinePoint { along: number; value: number }

export function drawLines(ctx: DrawContext): void {
  for (const entry of seriesOfType(ctx.chart, 'line')) {
    if (entry.data.length === 0) continue
    drawStaircaseLine(ctx, entry.data, seriesRole(entry.globalIdx))
  }
}

function drawStaircaseLine(ctx: DrawContext, data: number[], role: Role): void {
  const { layout, orientation: o, charset } = ctx
  const points = data.map((v, i): LinePoint => ({ along: bandCenter(layout, i), value: valueIndex(layout, v) }))
  const put = (along: number, value: number, ch: string) => putInPlot(ctx, along, value, ch, role)

  if (points.length === 1) {
    put(points[0]!.along, points[0]!.value, o.alongGlyph(charset))
    return
  }
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i]!
    const p2 = points[i + 1]!
    if (p1.value === p2.value) {
      drawFlat(put, p1.along, p2.along, p1.value, o.alongGlyph(charset))
      continue
    }
    drawStep(ctx, put, p1, p2)
    if (o.extendsLineEnds) drawLineEnds(ctx, put, p1, p2, i === 0, i === points.length - 2)
  }
}

type Put = (along: number, value: number, ch: string) => void

/** A flat run from `from` to `to` (both included) at one value. */
function drawFlat(put: Put, from: number, to: number, value: number, glyph: string): void {
  // Positions are finite; the budget catches a run that is still absurdly long.
  for (let a = from; a <= to; a++) {
    checkBudget()
    put(a, value, glyph)
  }
}

/** Flat to the midpoint, corner, across to the new value, corner, flat to the next point. */
function drawStep(ctx: DrawContext, put: Put, p1: LinePoint, p2: LinePoint): void {
  const { orientation: o, charset } = ctx
  const mid = Math.round((p1.along + p2.along) / 2)
  const corners = o.stepCorners(charset, p2.value > p1.value)

  drawFlat(put, p1.along, mid - 1, p1.value, o.alongGlyph(charset))
  put(mid, p1.value, corners.first)
  // The loop covers the value cells only: values far outside the axis would
  // make it long, and putInPlot drops every cell outside the plot anyway.
  const lowest = Math.max(Math.min(p1.value, p2.value) + 1, 0)
  const highest = Math.min(Math.max(p1.value, p2.value), ctx.layout.valueCells)
  for (let v = lowest; v < highest; v++) {
    put(mid, v, o.acrossGlyph(charset))
  }
  put(mid, p2.value, corners.second)
  drawFlat(put, mid + 1, p2.along, p2.value, o.alongGlyph(charset))
}

/** The line runs on a quarter band before the first and after the last point. */
function drawLineEnds(ctx: DrawContext, put: Put, p1: LinePoint, p2: LinePoint, first: boolean, last: boolean): void {
  const { orientation: o, charset } = ctx
  const glyph = o.alongGlyph(charset)
  const quarter = Math.floor((p2.along - p1.along) / 4)
  if (first) {
    drawFlat(put, p1.along - quarter, p1.along - 1, p1.value, glyph)
  }
  if (last) {
    drawFlat(put, p2.along + 1, p2.along + quarter, p2.value, glyph)
  }
}
