// ============================================================================
// XY chart legend
//
// Above the plot, shown for more than one series: the symbol of each series in
// its series role, followed by "Bar n" or "Line n". The entries are split into
// as many centered rows as the width of the picture needs.
// ============================================================================

import { type DrawContext, putText } from './draw-context.js'
import { seriesRole } from './series.js'
import type { XYChart } from './types.js'
import type { Charset } from './charset.js'

interface LegendItem { symbol: string; label: string; globalIdx: number }

const ITEM_GAP = 2

function legendItems(chart: XYChart, charset: Charset): LegendItem[] {
  const items: LegendItem[] = []
  let barCount = 0
  let lineCount = 0
  chart.series.forEach((s, globalIdx) => {
    if (s.type === 'bar') items.push({ symbol: charset.bar, label: `Bar ${++barCount}`, globalIdx })
    else items.push({ symbol: charset.hLine, label: `Line ${++lineCount}`, globalIdx })
  })
  return items
}

/** Cells of one entry: "symbol space label". */
function itemWidth(item: LegendItem): number {
  return 2 + item.label.length
}

/** Cells of a row of entries with a gap between them. */
function rowWidth(row: LegendItem[]): number {
  return row.reduce((sum, item) => sum + itemWidth(item), 0) + ITEM_GAP * (row.length - 1)
}

/** The entries in order, split into rows that fit into `width` (a row has at least one entry). */
function legendRows(items: LegendItem[], width: number): LegendItem[][] {
  const rows: LegendItem[][] = []
  for (const item of items) {
    const row = rows.at(-1)
    if (row && rowWidth([...row, item]) <= width) row.push(item)
    else rows.push([item])
  }
  return rows
}

/** Number of legend rows for a picture of `width` cells; 0 if there is no legend. */
export function legendRowCount(chart: XYChart, charset: Charset, width: number): number {
  if (chart.series.length <= 1) return 0
  return legendRows(legendItems(chart, charset), width).length
}

export function drawLegend(ctx: DrawContext): void {
  if (!ctx.layout.hasLegend) return
  const rows = legendRows(legendItems(ctx.chart, ctx.charset), ctx.layout.width)
  rows.forEach((row, i) => drawLegendRow(ctx, row, ctx.layout.legendTop + i))
}

function drawLegendRow(ctx: DrawContext, row: LegendItem[], y: number): void {
  let col = Math.max(0, Math.floor(ctx.layout.width / 2 - rowWidth(row) / 2))
  row.forEach((item, i) => {
    if (i > 0) col += ITEM_GAP
    ctx.canvas.set(col, y, item.symbol, seriesRole(item.globalIdx))
    putText(ctx, col + 2, y, item.label, 'text')
    col += itemWidth(item)
  })
}
