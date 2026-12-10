import type { XYChart, XYAxis, XYChartSeries } from './types.js'
import { runHandlers, type LineHandler } from '../../core/line-handlers.js'
import { backtickedMarkdownLabel } from '../../core/markdown-label.js'

// ============================================================================
// XY Chart parser
//
// Parses Mermaid xychart-beta syntax into a typed XYChart structure.
//
// Supported directives:
//   xychart-beta [horizontal]
//   title "Chart Title"                    — quotes optional
//   x-axis [label1, label2, ...]          — categorical
//   x-axis min --> max                     — numeric range
//   x-axis "Axis Title" [label1, ...]      — with title
//   x-axis "Axis Title" min --> max        — with title
//   x-axis "Axis Title"                    — title only (quotes optional everywhere)
//   y-axis (same patterns)
//   bar [val1, val2, ...]
//   line [val1, val2, ...]
// ============================================================================

/**
 * Parse a Mermaid xychart-beta diagram from preprocessed lines.
 * Lines should already be trimmed and comment-stripped.
 */
export function parseXYChart(lines: string[]): XYChart {
  const chart: XYChart = { title: undefined, horizontal: false, xAxis: {}, yAxis: {}, series: [] }

  for (const line of lines) {
    runHandlers(LINE_HANDLERS, line, chart)
  }

  applyDefaultYRange(chart)
  return chart
}

/** Order matters: the first handler that recognises the line wins. */
const LINE_HANDLERS: LineHandler<XYChart>[] = [
  handleHeader,
  handleTitle,
  handleXAxisCategories,
  handleXAxisRange,
  handleXAxisTitle,
  handleYAxisRange,
  handleYAxisTitle,
  handleBar,
  handleLine,
]

const NUMBER = '-?\\d+(?:\\.\\d+)?'
// A title is quoted (group 1) or bare (group 2): free text without quotes or brackets.
const AXIS_TITLE = '(?:"([^"]*)"|([^"\\s\\[\\]][^"\\[\\]]*?))'

/** `title "Chart Title"` or `title Chart Title`: quoted (group 1) or bare (group 2). */
export const TITLE_FORM = /^title\s+(?:"([^"]+)"|([^"\s][^"]*?))\s*$/

/** Patterns of the lines of one axis, groups: title (1 quoted, 2 bare), then the data. */
export function axisForms(axis: 'x' | 'y'): { categories: RegExp; range: RegExp; titleOnly: RegExp } {
  return {
    categories: new RegExp(`^${axis}-axis\\s+(?:${AXIS_TITLE}\\s*)?\\[([^\\]]+)\\]`),
    range: new RegExp(`^${axis}-axis\\s+(?:${AXIS_TITLE}\\s+)?(${NUMBER})\\s*-->\\s*(${NUMBER})`),
    titleOnly: new RegExp(`^${axis}-axis\\s+(?!.*-->)(?!${NUMBER}\\s*\\S{1,3}\\s*${NUMBER}\\s*$)${AXIS_TITLE}\\s*$`),
  }
}

const X_FORMS = axisForms('x')
const Y_FORMS = axisForms('y')

/** `xychart-beta [horizontal]`; the header itself sets no data */
function handleHeader(line: string, chart: XYChart): boolean {
  if (!/^xychart(-beta)?\b/i.test(line)) return false
  if (/\bhorizontal\b/i.test(line)) chart.horizontal = true
  return true
}

function handleTitle(line: string, chart: XYChart): boolean {
  const match = line.match(TITLE_FORM)
  if (!match) return false
  chart.title = backtickedMarkdownLabel((match[1] ?? match[2])!)
  return true
}

/** `x-axis [a, b, c]`, optionally with a title (categorical) */
function handleXAxisCategories(line: string, chart: XYChart): boolean {
  const match = line.match(X_FORMS.categories)
  if (!match) return false
  setAxisTitle(chart.xAxis, match)
  chart.xAxis.categories = parseCategories(match[3]!)
  return true
}

/** `x-axis min --> max`, optionally with a title (numeric range) */
function handleXAxisRange(line: string, chart: XYChart): boolean {
  const match = line.match(X_FORMS.range)
  if (!match) return false
  applyRangeMatch(chart.xAxis, match)
  return true
}

/** `x-axis Title` without categories or range */
function handleXAxisTitle(line: string, chart: XYChart): boolean {
  const match = line.match(X_FORMS.titleOnly)
  if (!match) return false
  setAxisTitle(chart.xAxis, match)
  return true
}

/** `y-axis min --> max`, optionally with a title (numeric range) */
function handleYAxisRange(line: string, chart: XYChart): boolean {
  const match = line.match(Y_FORMS.range)
  if (!match) return false
  applyRangeMatch(chart.yAxis, match)
  return true
}

/** `y-axis Title` without a range */
function handleYAxisTitle(line: string, chart: XYChart): boolean {
  const match = line.match(Y_FORMS.titleOnly)
  if (!match) return false
  setAxisTitle(chart.yAxis, match)
  return true
}

/** `bar [v1, v2, ...]` */
function handleBar(line: string, chart: XYChart): boolean {
  const match = line.match(/^bar\s+\[([^\]]+)\]/)
  if (!match) return false
  pushSeries(chart, 'bar', match[1]!)
  return true
}

/** `line [v1, v2, ...]` */
function handleLine(line: string, chart: XYChart): boolean {
  const match = line.match(/^line\s+\[([^\]]+)\]/)
  if (!match) return false
  pushSeries(chart, 'line', match[1]!)
  return true
}

/** Adds a series; one with a value that is no finite number is left out (the syntax check names the value). */
function pushSeries(chart: XYChart, type: 'bar' | 'line', values: string): void {
  const data = parseNumericArray(values)
  if (data.every(Number.isFinite)) chart.series.push({ type, data })
}

/** Sets the optional axis title from group 1 (quoted) or 2 (bare). */
function setAxisTitle(axis: XYAxis, match: RegExpMatchArray): void {
  const title = match[1] || match[2]
  if (title) axis.title = backtickedMarkdownLabel(title)
}

/** Sets the optional axis title and the range (groups 3 and 4). */
function applyRangeMatch(axis: XYAxis, match: RegExpMatchArray): void {
  setAxisTitle(axis, match)
  const range = { min: parseFloat(match[3]!), max: parseFloat(match[4]!) }
  // A range beyond the number range cannot be drawn; the axis keeps the range of the data.
  if (Number.isFinite(range.max - range.min)) axis.range = range
}

/** Y-axis fallback: derive the range from the data, or use 0 to 100 without data. */
function applyDefaultYRange(chart: XYChart): void {
  if (!chart.yAxis.range && chart.series.length > 0) {
    chart.yAxis.range = deriveYRange(chart.series)
  }
  if (!chart.yAxis.range) {
    chart.yAxis.range = { min: 0, max: 100 }
  }
}

/** Range that covers all series values with 10% padding on both sides. */
function deriveYRange(series: XYChartSeries[]): { min: number; max: number } {
  const allValues = series.flatMap(s => s.data)
  const dataMin = Math.min(...allValues)
  const dataMax = Math.max(...allValues)
  const span = dataMax - dataMin || 1
  // Add 10% padding
  let min = dataMin - span * 0.1
  const max = dataMax + span * 0.1
  // Floor to 0 if all values are positive and min is close to 0
  if (min > 0 && min < span * 0.5) min = 0
  return { min, max }
}

function parseCategories(str: string): string[] {
  return str.split(',').map(s => s.trim().replace(/^"(.*)"$/, '$1'))
}

function parseNumericArray(str: string): number[] {
  // Same reading as the syntax check: an empty value is no number.
  return str.split(',').map(s => (s.trim() === '' ? NaN : Number(s.trim())))
}
