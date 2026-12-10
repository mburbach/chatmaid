// ============================================================================
// Pie layout
//
// Slices are drawn largest first, as in Mermaid. Empty slices are left out as
// in Mermaid; slices below 1 %, which Mermaid leaves out of its circle, are
// kept, since a bar shows them well. The largest fills the whole bar width, the others
// are scaled to it, each with at least one character.
// ============================================================================

import type { Charset } from './charset.js'
import type { Pie } from './types.js'

/** Characters of the largest bar. */
export const BAR_WIDTH = 30

export interface SliceRow {
  label: string
  bar: string
  percent: string
  /** The value as written; undefined unless `showData`. */
  value: string | undefined
}

/** The slices that are drawn, largest first; equal values keep the order of the source. */
function visibleSlices(pie: Pie) {
  const total = pie.slices.reduce((sum, slice) => sum + slice.value, 0)
  return pie.slices
    .filter(slice => slice.value > 0)
    .sort((a, b) => b.value - a.value)
    .map(slice => ({ slice, percent: (slice.value / total) * 100 }))
}

/** The bar for `share` of the largest value (0..1), with a half character if the set has one and the rest is 0.5 or more. */
export function barFor(share: number, charset: Charset): string {
  const exact = share * BAR_WIDTH
  if (charset.half === undefined) return charset.full.repeat(Math.max(1, Math.round(exact)))
  const whole = Math.floor(exact)
  const half = exact - whole >= 0.5 || whole === 0
  return charset.full.repeat(whole) + (half ? charset.half : '')
}

/** The share with one decimal; a share that would read 0.0 % reads < 0.1 %. */
function formatPercent(percent: number): string {
  return percent < 0.05 ? '< 0.1 %' : `${percent.toFixed(1)} %`
}

export function layoutPie(pie: Pie, charset: Charset): SliceRow[] {
  const shown = visibleSlices(pie)
  const largest = shown[0]?.slice.value ?? 0
  return shown.map(({ slice, percent }) => ({
    label: slice.label,
    bar: barFor(slice.value / largest, charset),
    percent: formatPercent(percent),
    value: pie.showData ? slice.written : undefined,
  }))
}
