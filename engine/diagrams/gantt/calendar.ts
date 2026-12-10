// ============================================================================
// Gantt calendar
//
// Time units and the calendar arithmetic the dates need, all in UTC.
// ============================================================================

export const SECOND = 1000
export const MINUTE = 60 * SECOND
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** A moment split into calendar fields; `month` counts from 1. */
export interface Fields {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

export function fieldsOf(time: number): Fields {
  const date = new Date(time)
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
  }
}

export function timeOf(fields: Fields): number {
  const date = new Date(0)
  date.setUTCFullYear(fields.year, fields.month - 1, fields.day)
  date.setUTCHours(fields.hour, fields.minute, fields.second, 0)
  return date.getTime()
}

export function daysInMonth(year: number, month: number): number {
  const date = new Date(0)
  date.setUTCFullYear(year, month, 0)
  return date.getUTCDate()
}

/** The moment `months` later; the day stays the same, or becomes the last of a shorter month. */
export function addMonths(time: number, months: number): number {
  const fields = fieldsOf(time)
  const index = fields.year * 12 + (fields.month - 1) + months
  const year = Math.floor(index / 12)
  const month = (index % 12 + 12) % 12 + 1
  return timeOf({ ...fields, year, month, day: Math.min(fields.day, daysInMonth(year, month)) })
}

/** Day of the week with Monday = 1 and Sunday = 7. */
export function isoWeekday(time: number): number {
  return new Date(time).getUTCDay() || 7
}

/** The first day of the month `months` after the month of `time`, at midnight. */
export function monthStart(time: number, months: number): number {
  const { year, month } = fieldsOf(time)
  return timeOf({ year, month: month + months, day: 1, hour: 0, minute: 0, second: 0 })
}
