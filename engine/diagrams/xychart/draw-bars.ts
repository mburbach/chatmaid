// ============================================================================
// XY chart bars
//
// One group of bars per category, one bar per bar series, each from the base
// of the value axis to its value.
// ============================================================================

import { type DrawContext, putInPlot } from './draw-context.js'
import { groupCells } from './orientation.js'
import { bandCenter, valueIndex } from './layout.js'
import { seriesOfType, seriesRole } from './series.js'
import type { Role } from '../../core/picture.js'

export function drawBars(ctx: DrawContext): void {
  const { chart, layout, orientation: o } = ctx
  const entries = seriesOfType(chart, 'bar')
  if (entries.length === 0) return

  const { barCount } = layout
  const thickness = o.barThickness(barCount, layout.band)
  const groupSize = groupCells(barCount, thickness)
  const baseIndex = valueIndex(layout, Math.max(0, layout.range.min))

  entries.forEach((entry, barIdx) => {
    const role = seriesRole(entry.globalIdx)
    entry.data.forEach((value, i) => {
      const groupStart = bandCenter(layout, i) - Math.floor(groupSize / 2)
      const barStart = groupStart + barIdx * (thickness + 1)
      drawBar(ctx, barStart, thickness, valueIndex(layout, value), baseIndex, role)
    })
  })
}

/**
 * One bar: `thickness` cells across the category axis, from the base index to
 * the value index. The loops stop at the plot's value cells, so values far
 * outside the axis do not make them long; cells outside the plot are dropped.
 */
function drawBar(ctx: DrawContext, barStart: number, thickness: number, index: number, baseIndex: number, role: Role): void {
  const { layout, charset } = ctx
  const from = Math.max(0, Math.min(baseIndex, index))
  const to = Math.min(layout.valueCells - 1, Math.max(baseIndex, index))
  for (let v = from; v <= to; v++) {
    for (let along = barStart; along < barStart + thickness; along++) {
      putInPlot(ctx, along, v, charset.bar, role)
    }
  }
}
