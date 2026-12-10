// ============================================================================
// XY chart orientation
//
// A vertical chart has its categories along the bottom and its values up the
// left side. A horizontal chart swaps them. Everything that differs between
// the two lives here, so the drawing code works in two axis-neutral numbers:
//
//   along: canvas position along the category axis (column when vertical,
//          row when horizontal)
//   value: index along the value axis, 0 at the base, growing up (vertical)
//          or to the right (horizontal)
//
// The differences that are no pure mirror image are named fields below.
// ============================================================================

import type { XYChart } from './types.js'
import type { Charset } from './charset.js'

const PLOT_WIDTH = 60
const PLOT_HEIGHT = 20

/** Cells of a group of bars: each `thickness` cells wide, one cell between neighbours. */
export function groupCells(barCount: number, thickness: number): number {
  return thickness * barCount + (barCount - 1)
}

export interface Point { x: number; y: number }

/** The plot area in canvas cells. */
export interface Plot { left: number; top: number; cols: number; rows: number }

export interface Orientation {
  /** Is the value axis the one on the left (true) or at the bottom (false)? */
  valueOnLeft: boolean
  /** Number of cells along the value axis. */
  valueCells: number
  /** Cells that one category takes along the category axis. */
  bandCells(dataCount: number, barCount: number): number
  plotSize(dataCount: number, band: number): { cols: number; rows: number }
  /** Title of the axis along the bottom edge (the category axis when vertical, the value axis when horizontal). */
  bottomTitle(chart: XYChart): string | undefined
  /** Title of the axis along the left edge (the value axis when vertical, the category axis when horizontal). */
  leftTitle(chart: XYChart): string | undefined
  /** Canvas cell for a position along the category axis and a value index. */
  cell(plot: Plot, along: number, value: number): Point
  /** First canvas coordinate and length of the plot along the category axis. */
  alongRange(plot: Plot): { start: number; length: number }

  /** Tick mark of the value axis at a value index. */
  valueTickMark(cs: Charset, value: number): string
  /** Tick mark of the category axis, or null if it has none. */
  categoryTickMark(cs: Charset): string | null
  /** Special case: only the vertical chart moves bottom labels that start left of the canvas back to column 0. */
  clampBottomLabels: boolean

  /** Cells thickness of one bar across the category axis. */
  barThickness(barCount: number, band: number): number

  /** Line glyph running along the category axis, and the one crossing it. */
  alongGlyph(cs: Charset): string
  acrossGlyph(cs: Charset): string
  /** Corners of a step in a line, at its start and at its end. */
  stepCorners(cs: Charset, rising: boolean): { first: string; second: string }
  /** Special case: only the vertical chart lets lines run on before the first and after the last point. */
  extendsLineEnds: boolean
}

export const verticalOrientation: Orientation = {
  valueOnLeft: true,
  valueCells: PLOT_HEIGHT,
  // At least the narrowest bar group (bars one cell wide) and a margin cell on each side.
  bandCells: (dataCount, barCount) => Math.max(
    Math.floor(Math.max(PLOT_WIDTH, dataCount * 6) / dataCount),
    groupCells(barCount, 1) + 2,
  ),
  plotSize: (dataCount, band) => ({ cols: band * dataCount, rows: PLOT_HEIGHT }),
  bottomTitle: chart => chart.xAxis.title,
  leftTitle: chart => chart.yAxis.title,
  cell: (plot, along, value) => ({ x: along, y: plot.top + (plot.rows - 1 - value) }),
  alongRange: plot => ({ start: plot.left, length: plot.cols }),
  valueTickMark: (cs, value) => (value === 0 ? cs.origin : cs.yTick),
  categoryTickMark: cs => cs.xTick,
  clampBottomLabels: true,
  barThickness: (barCount, band) => {
    const usable = Math.max(1, band - 2)
    const gaps = barCount - 1
    return Math.max(1, Math.min(Math.floor((usable - gaps) / barCount), 8))
  },
  alongGlyph: cs => cs.hLine,
  acrossGlyph: cs => cs.vLine,
  stepCorners: (cs, rising) => (rising
    ? { first: cs.cornerBR, second: cs.cornerTL }
    : { first: cs.cornerTR, second: cs.cornerBL }),
  extendsLineEnds: true,
}

export const horizontalOrientation: Orientation = {
  valueOnLeft: false,
  valueCells: PLOT_WIDTH,
  // At least the bar group (one row per bar) plus a margin row.
  bandCells: (dataCount, barCount) => Math.max(2, Math.floor(PLOT_HEIGHT / dataCount), groupCells(barCount, 1) + 1),
  plotSize: (dataCount, band) => ({ cols: PLOT_WIDTH, rows: band * dataCount }),
  bottomTitle: chart => chart.yAxis.title,
  leftTitle: chart => chart.xAxis.title,
  cell: (plot, along, value) => ({ x: plot.left + value, y: along }),
  alongRange: plot => ({ start: plot.top, length: plot.rows }),
  valueTickMark: cs => cs.xTick,
  categoryTickMark: () => null,
  clampBottomLabels: false,
  barThickness: () => 1,
  alongGlyph: cs => cs.vLine,
  acrossGlyph: cs => cs.hLine,
  stepCorners: (cs, rising) => (rising
    ? { first: cs.cornerBL, second: cs.cornerTR }
    : { first: cs.cornerBR, second: cs.cornerTL }),
  extendsLineEnds: false,
}
