// ============================================================================
// Gantt drawing
//
// The grid under the bars first, then the axis, the names and the bars and
// milestones over the grid, so a dotted line shows only where no bar is.
// ============================================================================

import type { Picture, Role } from '../../core/picture.js'
import { LineCanvas } from '../../core/line-canvas.js'
import type { BarKind, Charset } from './charset.js'
import type { Gantt, Task } from './types.js'
import type { GanttLayout, Row } from './layout.js'
import { pointOf } from './scale.js'
import { AXIS_ROLE, TEXT_ROLE, sectionRole, taskRole } from './roles.js'

interface DrawContext {
  canvas: LineCanvas
  charset: Charset
  layout: GanttLayout
}

/** Write `text` from (x, y) to the right; blanks leave what is there. */
function putText(ctx: DrawContext, x: number, y: number, text: string, role: Role): void {
  ;[...text].forEach((char, i) => {
    if (char !== ' ') ctx.canvas.set(x + i, y, char, role)
  })
}

function drawTitle(ctx: DrawContext, title: string | undefined): void {
  if (title !== undefined) putText(ctx, ctx.layout.areaX, ctx.layout.titleY!, title, TEXT_ROLE)
}

function drawAxis(ctx: DrawContext): void {
  const { layout, charset } = ctx
  putText(ctx, layout.areaX, layout.axisY, charset.axis.repeat(layout.scale.columns), AXIS_ROLE)
  for (const tick of layout.ticks) {
    putText(ctx, layout.areaX + tick.column, layout.axisY, charset.tick, AXIS_ROLE)
    putText(ctx, layout.areaX + tick.column, layout.labelY, tick.label, TEXT_ROLE)
  }
}

function drawGrid(ctx: DrawContext): void {
  const { layout, charset } = ctx
  for (const row of layout.rows.filter(row => row.task)) {
    for (const tick of layout.ticks) putText(ctx, layout.areaX + tick.column, row.y, charset.grid, AXIS_ROLE)
  }
}

function drawName(ctx: DrawContext, row: Row): void {
  putText(ctx, 0, row.y, row.text, row.task ? TEXT_ROLE : sectionRole(row.section))
}

/** The state that decides the character of a bar. */
function barKind(task: Task): BarKind {
  if (task.done) return 'done'
  if (task.active) return 'active'
  return task.crit ? 'crit' : 'normal'
}

/** A milestone takes the column of its moment, a bar the columns from its start to its end, at least one. */
function drawTask(ctx: DrawContext, task: Task, y: number): void {
  const { layout, charset } = ctx
  const first = layout.scale.column(task.milestone ? pointOf(task) : task.start)
  const length = task.milestone ? 1 : Math.max(1, layout.scale.column(task.shown) - first)
  const char = task.milestone ? charset.milestone : charset.bars[barKind(task)]
  putText(ctx, layout.areaX + first, y, char.repeat(length), taskRole(task))
}

export function drawGantt(gantt: Gantt, layout: GanttLayout, charset: Charset): Picture {
  const ctx: DrawContext = { canvas: new LineCanvas(layout.width, layout.height), charset, layout }
  drawGrid(ctx)
  drawTitle(ctx, gantt.title)
  drawAxis(ctx)
  for (const row of layout.rows) {
    drawName(ctx, row)
    if (row.task) drawTask(ctx, row.task, row.y)
  }
  return ctx.canvas.toPicture()
}
