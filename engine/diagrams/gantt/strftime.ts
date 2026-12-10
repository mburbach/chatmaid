// ============================================================================
// Gantt axis labels
//
// The label of a tick follows `axisFormat`, a subset of strftime: %d %m %y %Y
// %b %B %a %A %H %M %S %e %j and %%. What is not a known conversion stays as
// it is.
// ============================================================================

import { DAY, MONTH_NAMES, WEEKDAY_NAMES, fieldsOf, timeOf } from './calendar.js'

const pad = (value: number, width: number, fill = '0') => String(value).padStart(width, fill)

/** The day of the year, starting at 1. */
function dayOfYear(time: number): number {
  const { year } = fieldsOf(time)
  return Math.floor((time - timeOf({ year, month: 1, day: 1, hour: 0, minute: 0, second: 0 })) / DAY) + 1
}

const CONVERSIONS: Record<string, (time: number) => string> = {
  d: time => pad(fieldsOf(time).day, 2),
  e: time => pad(fieldsOf(time).day, 2, ' '),
  m: time => pad(fieldsOf(time).month, 2),
  y: time => pad(fieldsOf(time).year % 100, 2),
  Y: time => String(fieldsOf(time).year),
  b: time => MONTH_NAMES[fieldsOf(time).month - 1]!.slice(0, 3),
  B: time => MONTH_NAMES[fieldsOf(time).month - 1]!,
  a: time => WEEKDAY_NAMES[new Date(time).getUTCDay()]!.slice(0, 3),
  A: time => WEEKDAY_NAMES[new Date(time).getUTCDay()]!,
  H: time => pad(fieldsOf(time).hour, 2),
  M: time => pad(fieldsOf(time).minute, 2),
  S: time => pad(fieldsOf(time).second, 2),
  j: time => pad(dayOfYear(time), 3),
  '%': () => '%',
}

export function formatAxis(time: number, format: string): string {
  return format.replace(/%(.)/g, (whole, key: string) => CONVERSIONS[key]?.(time) ?? whole)
}
