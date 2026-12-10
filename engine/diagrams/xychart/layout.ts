// ============================================================================
// XY chart layout
//
// Sizes and positions: how many categories there are, which ticks the value
// axis gets, how big the plot is and where it sits on the canvas.
// ============================================================================

import type { XYChart } from './types.js'
import type { Orientation, Plot } from './orientation.js'
import { niceTickValues, formatTickValue, padFlatRange } from './ticks.js'
import { legendRowCount } from './legend.js'
import { titleLines as wrapTitle } from './title-lines.js'
import type { Charset } from './charset.js'

export interface Layout {
  dataCount: number
  range: { min: number; max: number }
  valueTicks: number[]
  valueInterval: number
  categoryLabels: string[]
  plot: Plot
  /** Cells of one category band along the category axis. */
  band: number
  /** First canvas coordinate and length of the plot along the category axis. */
  alongStart: number
  alongLength: number
  valueCells: number
  /** Lines of the chart title, from row 0. */
  titleLines: string[]
  hasLegend: boolean
  /** First row of the legend. */
  legendTop: number
  /** First row of the bottom axis title. */
  bottomTitleTop: number
  /** Rows the legend takes above the plot (0 without a legend). */
  legendRows: number
  /** Number of bar series. */
  barCount: number
  /** Lines of the left axis title, in the rows right above the plot. */
  leftTitleLines: string[]
  /** Lines of the bottom axis title, in the last rows of the picture. */
  bottomTitleLines: string[]
  width: number
  height: number
}

/** The layout of a chart, or null if there is nothing to draw. */
export function computeLayout(chart: XYChart, o: Orientation, charset: Charset): Layout | null {
  const dataCount = getDataCount(chart)
  if (dataCount === 0) return null

  const range = padFlatRange(chart.yAxis.range!)
  if (!Number.isFinite(range.max - range.min)) return null
  const { interval: valueInterval, ticks: valueTicks } = niceTickValues(range.min, range.max)
  const categoryLabels = getCategoryLabels(chart, dataCount)
  const gutterLabels = o.valueOnLeft ? valueTicks.map(v => formatTickValue(v, valueInterval)) : categoryLabels
  const gutter = Math.max(0, ...gutterLabels.map(l => l.length)) + 1

  const barCount = chart.series.filter(s => s.type === 'bar').length
  const band = o.bandCells(dataCount, barCount)
  const hasLegend = chart.series.length > 1
  const size = o.plotSize(dataCount, band)
  const left = gutter + 1 // +1 for axis character
  const width = left + size.cols + 2
  // The width does not depend on the legend, so the legend wraps to it, not the other way round.
  const legendRows = legendRowCount(chart, charset, width)
  const titleLines = wrapTitle(chart.title, width)
  const leftTitleLines = wrapTitle(o.leftTitle(chart), width)
  const bottomTitleLines = wrapTitle(o.bottomTitle(chart), width)
  const rowsAbove = rowsAboveTitle(titleLines.length, legendRows, leftTitleLines.length)
  const plot: Plot = { left, top: rowsAbove.plotTop, ...size }
  const { start, length } = o.alongRange(plot)
  return {
    dataCount, range, valueTicks, valueInterval, categoryLabels, plot, band,
    alongStart: start, alongLength: length, valueCells: o.valueCells,
    titleLines, hasLegend, legendRows, legendTop: rowsAbove.legendTop, barCount, leftTitleLines, bottomTitleLines,
    width,
    bottomTitleTop: plot.top + plot.rows + 2,
    height: plot.top + plot.rows + 2 + bottomTitleLines.length,
  }
}

/**
 * First row of the legend and of the plot. A chart title is followed by the
 * legend and a blank row; a left axis title that follows a legend without
 * chart title gets a blank row too.
 */
function rowsAboveTitle(titleRows: number, legendRows: number, leftTitleRows: number): { legendTop: number; plotTop: number } {
  const blank = titleRows > 0 || (legendRows > 0 && leftTitleRows > 0) ? 1 : 0
  return { legendTop: titleRows, plotTop: titleRows + legendRows + blank + leftTitleRows }
}

/** Index of a value along the value axis (0 at the low end of the range). Values outside the range give indices outside 0..valueCells-1; drawing code limits its loops. */
export function valueIndex(layout: Layout, v: number): number {
  const { min, max } = layout.range
  const t = (v - min) / (max - min || 1)
  return Math.round(t * (layout.valueCells - 1))
}

/** Canvas position of the middle of category `i` along the category axis. */
export function bandCenter(layout: Layout, i: number): number {
  return layout.alongStart + Math.floor(layout.band * (i + 0.5))
}

function getDataCount(chart: XYChart): number {
  if (chart.xAxis.categories) return chart.xAxis.categories.length
  for (const s of chart.series) {
    if (s.data.length > 0) return s.data.length
  }
  return 0
}

function getCategoryLabels(chart: XYChart, count: number): string[] {
  if (chart.xAxis.categories) return chart.xAxis.categories
  if (chart.xAxis.range) {
    const { min, max } = chart.xAxis.range
    const step = count > 1 ? (max - min) / (count - 1) : 0
    const spread = count > 1 ? Math.abs(step) : Math.abs(max - min)
    // Category values are not on round steps, so they get one decimal more than the spread of one step.
    return Array.from({ length: count }, (_, i) => formatTickValue(min + step * i, spread / 10 || 0.1))
  }
  return Array.from({ length: count }, (_, i) => String(i + 1))
}
