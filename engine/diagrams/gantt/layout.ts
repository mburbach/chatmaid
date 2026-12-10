// ============================================================================
// Gantt layout
//
// Top to bottom: the title and a blank row if there is a title, the tick
// labels, the axis line, then one row per section name and per task. Left
// the name column, right of it the bar area.
// ============================================================================

import { checkPictureSize } from '../../core/budget.js'
import type { Gantt, Task } from './types.js'
import { buildScale, type Scale } from './scale.js'
import { chooseTicks, type Tick } from './ticks.js'

/** Blanks after the longest name. */
const NAME_GAP = 2
/** How far a task is indented under its section name. */
const INDENT = '  '

/** A row of the chart: the name of a section, or a task. */
export interface Row {
  y: number
  /** What stands in the name column, indented for a task under a section. */
  text: string
  /** The section named by the row, or the section of the task. */
  section: number | undefined
  /** The task of the row, undefined for a section name. */
  task: Task | undefined
}

export interface GanttLayout {
  width: number
  height: number
  /** The x of the bar area. */
  areaX: number
  titleY: number | undefined
  labelY: number
  axisY: number
  scale: Scale
  ticks: Tick[]
  rows: Row[]
}

const textWidth = (text: string) => [...text].length

/** The rows without their y: a section name before the first task of the section, then the tasks. */
function rowsOf(gantt: Gantt): Omit<Row, 'y'>[] {
  const rows: Omit<Row, 'y'>[] = []
  let current: number | undefined
  for (const task of gantt.tasks) {
    if (task.section !== undefined && task.section !== current) {
      rows.push({ text: gantt.sections[task.section]!, section: task.section, task: undefined })
    }
    current = task.section
    rows.push({ text: (task.section === undefined ? '' : INDENT) + task.name, section: task.section, task })
  }
  return rows
}

/** The width the picture needs: the name column and bar area, the title, the last tick label that may stick out. */
function widthOf(areaX: number, gantt: Gantt, scale: Scale, ticks: Tick[]): number {
  const lastTick = ticks.at(-1)
  const label = lastTick ? areaX + lastTick.column + textWidth(lastTick.label) : 0
  const title = gantt.title === undefined ? 0 : areaX + textWidth(gantt.title)
  return Math.max(areaX + scale.columns, label, title)
}

export function layoutGantt(gantt: Gantt): GanttLayout {
  const scale = buildScale(gantt.tasks)
  const ticks = chooseTicks(scale, gantt.axisFormat, gantt.tickInterval)
  const rows = rowsOf(gantt)
  const areaX = Math.max(...rows.map(row => textWidth(row.text))) + NAME_GAP
  const titleY = gantt.title === undefined ? undefined : 0
  const labelY = titleY === undefined ? 0 : 2
  const axisY = labelY + 1
  const width = widthOf(areaX, gantt, scale, ticks)
  const height = axisY + 1 + rows.length
  checkPictureSize(width, height)
  return {
    width,
    height,
    areaX,
    titleY,
    labelY,
    axisY,
    scale,
    ticks,
    rows: rows.map((row, i) => ({ ...row, y: axisY + 1 + i })),
  }
}
