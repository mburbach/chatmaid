// ============================================================================
// XY chart series
//
// Which series are bars or lines, and the role (color) each one is drawn in.
// ============================================================================

import type { XYChart, XYChartSeries } from './types.js'
import type { Role } from '../../core/picture.js'

interface SeriesEntry { data: number[]; globalIdx: number }

/** The role of the cells of a data series. */
export function seriesRole(index: number): Role {
  return `series-${index}`
}

/** The series of one type, each with its index among all series. */
export function seriesOfType(chart: XYChart, type: XYChartSeries['type']): SeriesEntry[] {
  const entries: SeriesEntry[] = []
  chart.series.forEach((s, globalIdx) => {
    if (s.type === type) entries.push({ data: s.data, globalIdx })
  })
  return entries
}
