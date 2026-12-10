// ============================================================================
// Gantt types
//
// What the parser produces: the title, the section names and the tasks with
// their dates. All dates are milliseconds since the epoch, read and written
// as UTC so that no time zone or daylight saving shifts a bar.
// ============================================================================

export interface Task {
  name: string
  /** Index into Gantt.sections, undefined for a task before the first section. */
  section: number | undefined
  done: boolean
  active: boolean
  crit: boolean
  milestone: boolean
  start: number
  /** Never before `start`; what a task that follows this one starts after. */
  end: number
  /** Where the bar stops, never after `end`: excluded days at its end are left out. */
  shown: number
}

export interface Gantt {
  title: string | undefined
  sections: string[]
  tasks: Task[]
  /** The strftime format of the tick labels, undefined for the default. */
  axisFormat: string | undefined
  /** The wish of the author, such as `1week`; undefined for none. */
  tickInterval: string | undefined
}

/** What decides on which days a task may run and how dates are read. */
export interface DateRules {
  /** dayjs format of the dates in the source. */
  dateFormat: string
  /** An end date names the last day of the task, so the bar runs one day longer. */
  inclusiveEndDates: boolean
  /** Lower-case: `weekends`, weekday names and dates. */
  excludes: string[]
  /** Dates that stay valid although `excludes` would remove them. */
  includes: string[]
  /** ISO weekday (1 = Monday) of the first day of the weekend; it has two days. */
  weekendStart: number
}
