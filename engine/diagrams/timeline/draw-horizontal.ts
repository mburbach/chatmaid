// ============================================================================
// Timeline horizontal drawing
//
// Each step draws one part of the layout. The dots come after the axis, so
// they overwrite it.
// ============================================================================

import type { Picture } from '../../core/picture.js'
import type { Charset } from './charset.js'
import type { Timeline } from './types.js'
import { periodRole, sectionRole } from './roles.js'
import { createContext, putCentered, putLines, putText, type DrawContext } from './draw-context.js'
import type { Bracket, Column, HorizontalLayout } from './horizontal-layout.js'
import { LEFT_MARGIN } from './horizontal-layout.js'

/** Where the axis starts: one cell left of the first column. */
const AXIS_START = LEFT_MARGIN - 1

export function drawHorizontal(timeline: Timeline, layout: HorizontalLayout, charset: Charset): Picture {
  const ctx = createContext(charset, layout.width, layout.height)
  layout.titleLines.forEach((line, i) => putCentered(ctx, layout.width, i, line))
  layout.brackets.forEach(bracket => drawBracket(ctx, timeline, bracket, layout.bracketY!))
  for (const column of layout.columns) drawTimeLines(ctx, timeline, column, layout.timeY)
  drawAxis(ctx, layout)
  for (const column of layout.columns) drawColumnDot(ctx, timeline, column, layout.axisY)
  for (const column of layout.columns) drawEvents(ctx, column, layout.axisY)
  return ctx.canvas.toPicture()
}

/** `┌─ Name ───┐` over the columns of a section. */
function drawBracket(ctx: DrawContext, timeline: Timeline, bracket: Bracket, y: number): void {
  const { hLine, cornerTL, cornerTR } = ctx.charset
  const name = timeline.sections[bracket.section]!
  const filler = hLine.repeat(Math.max(0, bracket.width - name.length - 6))
  const text = `${cornerTL}${hLine} ${name} ${hLine}${filler}${cornerTR}`
  putText(ctx, bracket.x, y, text, sectionRole(bracket.section))
}

function drawTimeLines(ctx: DrawContext, timeline: Timeline, column: Column, y: number): void {
  putLines(ctx, column.x, y, column.timeLines, periodRole(timeline, column.index))
}

function drawAxis(ctx: DrawContext, layout: HorizontalLayout): void {
  const { hLine, arrowRight } = ctx.charset
  putText(ctx, AXIS_START, layout.axisY, hLine.repeat(layout.arrowX - AXIS_START), 'line')
  putText(ctx, layout.arrowX, layout.axisY, arrowRight, 'line')
}

function drawColumnDot(ctx: DrawContext, timeline: Timeline, column: Column, y: number): void {
  putText(ctx, column.dotX, y, ctx.charset.dot, periodRole(timeline, column.index))
}

/** The stem under the dot and the events hanging from it with ├ and └. */
function drawEvents(ctx: DrawContext, column: Column, axisY: number): void {
  const { vLine, branch, last } = ctx.charset
  if (column.events.length === 0) return
  putText(ctx, column.dotX, axisY + 1, vLine, 'line')
  let y = axisY + 2
  column.events.forEach((lines, i) => {
    const isLast = i === column.events.length - 1
    lines.forEach((line, row) => {
      const mark = row === 0 ? (isLast ? last : branch) : isLast ? ' ' : vLine
      putText(ctx, column.dotX, y, mark, 'line')
      putText(ctx, column.dotX + 2, y, line, 'text')
      y++
    })
  })
}
