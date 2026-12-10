// ============================================================================
// Timeline vertical drawing
//
// The axis is drawn first, the dots and time points over it.
// ============================================================================

import type { Picture } from '../../core/picture.js'
import type { Charset } from './charset.js'
import type { Timeline } from './types.js'
import { periodRole, sectionRole } from './roles.js'
import { createContext, putLines, putText, type DrawContext } from './draw-context.js'
import type { SectionHeader, VerticalLayout, VerticalPeriod } from './vertical-layout.js'
import { LEFT_MARGIN } from './vertical-layout.js'

export function drawVertical(timeline: Timeline, layout: VerticalLayout, charset: Charset): Picture {
  const ctx = createContext(charset, layout.width, layout.height)
  putLines(ctx, LEFT_MARGIN, 0, layout.titleLines, 'text')
  layout.headers.forEach(header => drawHeader(ctx, timeline, header, layout.headerWidth))
  drawAxis(ctx, layout)
  for (const period of layout.periods) drawPeriod(ctx, timeline, period, layout)
  return ctx.canvas.toPicture()
}

/** `── Name ────` across the picture. */
function drawHeader(ctx: DrawContext, timeline: Timeline, header: SectionHeader, width: number): void {
  const { hLine } = ctx.charset
  const name = timeline.sections[header.section]!
  const text = `${hLine}${hLine} ${name} `
  const line = text + hLine.repeat(Math.max(0, width - text.length))
  putText(ctx, LEFT_MARGIN, header.y, line, sectionRole(header.section))
}

/** The axis from the first to the last time point, ending in an arrow. */
function drawAxis(ctx: DrawContext, layout: VerticalLayout): void {
  const { vLine, arrowDown } = ctx.charset
  for (const [i, period] of layout.periods.entries()) {
    const isLast = i === layout.periods.length - 1
    // The row under a time point belongs to the axis, except under the last one.
    const stop = period.y + period.rows + (isLast ? 0 : 1)
    for (let y = period.y; y < stop; y++) putText(ctx, layout.axisX, y, vLine, 'line')
  }
  putText(ctx, layout.axisX, layout.arrowY, arrowDown, 'line')
}

function drawPeriod(ctx: DrawContext, timeline: Timeline, period: VerticalPeriod, layout: VerticalLayout): void {
  const role = periodRole(timeline, period.index)
  putLines(ctx, LEFT_MARGIN, period.y, period.timeLines, role)
  putText(ctx, layout.axisX, period.y, ctx.charset.dot, role)
  putLines(ctx, layout.textX, period.y, period.eventLines, 'text')
}
