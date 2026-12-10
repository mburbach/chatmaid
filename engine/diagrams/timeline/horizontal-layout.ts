// ============================================================================
// Timeline horizontal layout
//
// One column per time point. A column is as wide as its time point or its
// longest event plus the room for the branch character, whichever is wider.
// The dot sits under the middle of the time point, the events hang from it.
// A section's bracket reaches one cell past its columns on each side and
// grows its last column when the section name does not fit.
//
// Rows from the top: title and a blank row, brackets, time points, axis, the
// stem under the dots, the events.
// ============================================================================

import type { Timeline } from './types.js'
import { textLines, widest } from './text-lines.js'

/** Cells left of the first column: the bracket reaches one cell further left. */
export const LEFT_MARGIN = 2
/** Cells between two columns. */
export const COLUMN_GAP = 3
/** Cells the bracket reaches past its columns, on each side. */
const BRACKET_REACH = 1
/** Cells a bracket needs besides the name: corner, line, space ... space, line, corner. */
const BRACKET_FRAME = 6
/** Cells from the dot to the event text: branch character and a space. */
const EVENT_INDENT = 2
/** Cells from the end of the last column to the end of the axis arrow. */
const AXIS_END = 2

export interface Column {
  /** Index of the time point in the timeline. */
  index: number
  x: number
  width: number
  dotX: number
  timeLines: string[]
  /** The lines of each event. */
  events: string[][]
}

export interface Bracket {
  section: number
  x: number
  width: number
}

export interface HorizontalLayout {
  width: number
  height: number
  titleLines: string[]
  columns: Column[]
  brackets: Bracket[]
  /** The rows below the title; bracketY is undefined without sections. */
  bracketY: number | undefined
  timeY: number
  axisY: number
  eventsY: number
  /** The x of the axis arrow. */
  arrowX: number
}

/** How far the dot is from the start of the column: the middle of the time point. */
function dotOffset(timeLines: string[]): number {
  return Math.floor((widest(timeLines) - 1) / 2)
}

function baseWidth(timeLines: string[], events: string[][]): number {
  const eventWidth = widest(events.flat())
  return Math.max(widest(timeLines), dotOffset(timeLines) + EVENT_INDENT + eventWidth)
}

/** The column widths, grown where a section name needs more room than its columns give. */
function columnWidths(timeline: Timeline, parts: { timeLines: string[]; events: string[][] }[]): number[] {
  const widths = parts.map(part => baseWidth(part.timeLines, part.events))
  timeline.sections.forEach((name, section) => {
    const members = timeline.periods.flatMap((period, i) => (period.section === section ? [i] : []))
    const last = members.at(-1)
    if (last === undefined) return
    const span = members.reduce((sum, i) => sum + widths[i]!, 0) + (members.length - 1) * COLUMN_GAP
    const missing = name.length + BRACKET_FRAME - (span + 2 * BRACKET_REACH)
    if (missing > 0) widths[last] = widths[last]! + missing
  })
  return widths
}

function buildColumns(timeline: Timeline): Column[] {
  const parts = timeline.periods.map(period => ({
    timeLines: textLines(period.time),
    events: period.events.map(textLines),
  }))
  const widths = columnWidths(timeline, parts)
  let x = LEFT_MARGIN
  return parts.map((part, index) => {
    const column = { index, x, width: widths[index]!, dotX: x + dotOffset(part.timeLines), ...part }
    x += column.width + COLUMN_GAP
    return column
  })
}

function buildBrackets(timeline: Timeline, columns: Column[]): Bracket[] {
  return timeline.sections.flatMap((_, section) => {
    const members = columns.filter(column => timeline.periods[column.index]!.section === section)
    const first = members[0]
    const last = members.at(-1)
    if (!first || !last) return []
    const x = first.x - BRACKET_REACH
    return [{ section, x, width: last.x + last.width + BRACKET_REACH - x }]
  })
}

export function layoutHorizontal(timeline: Timeline, titleLines: string[]): HorizontalLayout {
  const columns = buildColumns(timeline)
  const brackets = buildBrackets(timeline, columns)
  const last = columns.at(-1)
  const columnsEnd = last ? last.x + last.width : LEFT_MARGIN

  const titleRows = titleLines.length > 0 ? titleLines.length + 1 : 0
  const bracketY = brackets.length > 0 ? titleRows : undefined
  const timeY = titleRows + (bracketY === undefined ? 0 : 1)
  const axisY = timeY + Math.max(1, ...columns.map(column => column.timeLines.length))
  const eventsY = axisY + 2
  const eventRows = Math.max(0, ...columns.map(column => column.events.flat().length))
  const hasEvents = columns.some(column => column.events.length > 0)

  return {
    width: Math.max(columnsEnd + AXIS_END, widest(titleLines)),
    height: axisY + 1 + (hasEvents ? 1 + eventRows : 0),
    titleLines,
    columns,
    brackets,
    bracketY,
    timeY,
    axisY,
    eventsY,
    arrowX: columnsEnd + 1,
  }
}
