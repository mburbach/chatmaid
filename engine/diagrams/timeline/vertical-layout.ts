// ============================================================================
// Timeline vertical layout
//
// The time points stand left-aligned in one column, the axis runs down
// beside it, the events follow right of the axis. A time point takes as many
// rows as its time lines or event lines need, one blank axis row follows it.
// A section starts with a header line that interrupts the axis.
// ============================================================================

import type { Timeline } from './types.js'
import { textLines, widest } from './text-lines.js'

/** Cells left of the time points and of the section headers. */
export const LEFT_MARGIN = 2
/** Cells between the time points and the axis. */
const TIME_TO_AXIS = 2
/** Cells between the axis and the events. */
const AXIS_TO_TEXT = 3
/** Cells a later line of an event is indented, so events stay apart. */
const CONTINUATION_INDENT = 2
/** Cells right of the widest line. */
const RIGHT_MARGIN = 2
/** Cells a header line needs besides the name: two dashes, space ... space, two dashes. */
const HEADER_FRAME = 6

export interface VerticalPeriod {
  /** Index of the time point in the timeline. */
  index: number
  y: number
  rows: number
  timeLines: string[]
  /** The event lines one under the other; the lines after the first of an event are indented. */
  eventLines: string[]
}

export interface SectionHeader {
  section: number
  y: number
}

export interface VerticalLayout {
  width: number
  height: number
  titleLines: string[]
  periods: VerticalPeriod[]
  headers: SectionHeader[]
  axisX: number
  textX: number
  /** The width of a header line, from LEFT_MARGIN. */
  headerWidth: number
  /** The y of the axis arrow, under the last time point. */
  arrowY: number
}

function indentFollowingLines(event: string): string[] {
  return textLines(event).map((line, i) => (i === 0 ? line : ' '.repeat(CONTINUATION_INDENT) + line))
}

export function layoutVertical(timeline: Timeline, titleLines: string[]): VerticalLayout {
  const timeWidth = widest(timeline.periods.flatMap(period => textLines(period.time)))
  const axisX = LEFT_MARGIN + timeWidth + TIME_TO_AXIS
  const textX = axisX + AXIS_TO_TEXT

  const periods: VerticalPeriod[] = []
  const headers: SectionHeader[] = []
  let y = titleLines.length > 0 ? titleLines.length + 1 : 0
  timeline.periods.forEach((period, index) => {
    if (period.section !== undefined && period.section !== timeline.periods[index - 1]?.section) {
      headers.push({ section: period.section, y: y++ })
    }
    const timeLines = textLines(period.time)
    const eventLines = period.events.flatMap(indentFollowingLines)
    const rows = Math.max(1, timeLines.length, eventLines.length)
    periods.push({ index, y, rows, timeLines, eventLines })
    y += rows + (index < timeline.periods.length - 1 ? 1 : 0)
  })

  const eventWidth = widest(periods.flatMap(period => period.eventLines))
  const nameWidth = widest(headers.map(header => timeline.sections[header.section]!))
  const contentWidth = Math.max(textX + eventWidth, LEFT_MARGIN + nameWidth + HEADER_FRAME, LEFT_MARGIN + widest(titleLines))
  return {
    width: contentWidth + RIGHT_MARGIN,
    height: y + 1,
    titleLines,
    periods,
    headers,
    axisX,
    textX,
    headerWidth: contentWidth - LEFT_MARGIN,
    arrowY: y,
  }
}
