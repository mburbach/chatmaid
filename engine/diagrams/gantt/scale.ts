// ============================================================================
// Gantt scale
//
// Maps time to columns. The unit is the day, or the hour when all tasks lie
// within one day. Up to 60 units each get as many columns as fit into 60; a
// longer span gets one column for several units, so the bar area never grows
// past about 60 columns.
// ============================================================================

import { DAY, HOUR } from './calendar.js'
import type { Task } from './types.js'

const MAX_UNITS = 60

export interface Scale {
  /** The moment of column 0. */
  origin: number
  /** The latest moment of any task. */
  last: number
  /** True when the unit is the hour. */
  hours: boolean
  /** Number of columns of the bar area; one more than the last moment needs, so it has room for a milestone or tick at the end. */
  columns: number
  /** The column of a moment. */
  column(time: number): number
}

/** The moment of a milestone: half its duration after the start, as in Mermaid. */
export function pointOf(task: Task): number {
  return task.start + (task.shown - task.start) / 2
}

export function buildScale(tasks: Task[]): Scale {
  const origin = Math.min(...tasks.map(task => task.start))
  const last = Math.max(...tasks.map(task => task.end))
  const hours = last - origin < DAY
  const unit = hours ? HOUR : DAY
  const units = Math.max(1, Math.ceil((last - origin) / unit))
  const msPerColumn = units <= MAX_UNITS ? unit / Math.max(1, Math.floor(MAX_UNITS / units)) : unit * Math.ceil(units / MAX_UNITS)
  const column = (time: number) => Math.floor((time - origin) / msPerColumn)
  return { origin, last, hours, columns: column(last) + 1, column }
}
