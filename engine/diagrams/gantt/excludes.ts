// ============================================================================
// Gantt excluded days
//
// `excludes` removes days from the calendar: weekends, weekday names and
// single dates. A task with a duration does not use them up: it runs on
// until the days it needs are there, as in Mermaid.
// ============================================================================

import { checkBudget } from '../../core/budget.js'
import { DAY, WEEKDAY_NAMES } from './calendar.js'
import { formatDate } from './date-format.js'
import type { DateRules } from './types.js'

/** Days a task is allowed to grow, as a guard against a calendar without free days. */
const MAX_GROWTH_DAYS = 10_000

/** Decides for a moment whether its day is excluded. */
type DayTest = (time: number) => boolean

/** Is `weekday` (0 = Sunday, as in Date.getUTCDay) removed by `weekends` or by its name? */
function weekdayExcluded(rules: DateRules, weekday: number): boolean {
  const iso = weekday || 7
  if (rules.excludes.includes('weekends') && (iso === rules.weekendStart || iso === rules.weekendStart + 1)) return true
  return rules.excludes.includes(WEEKDAY_NAMES[weekday]!.toLowerCase())
}

/** Do `excludes` and `includes` name weekdays only, so that a day is excluded by its weekday alone? */
function onlyWeekdays(rules: DateRules): boolean {
  return rules.includes.length === 0
    && rules.excludes.every(name => name === 'weekends' || WEEKDAY_NAMES.some(day => day.toLowerCase() === name))
}

/**
 * The test for the days of one task. Without dates among `excludes` and
 * `includes` only the weekday counts and the test is a table lookup; with
 * dates each day is written out and compared.
 */
function dayTest(rules: DateRules): DayTest {
  const byWeekday = WEEKDAY_NAMES.map((_, weekday) => weekdayExcluded(rules, weekday))
  if (onlyWeekdays(rules)) return time => byWeekday[new Date(time).getUTCDay()]!
  return time => {
    const names = [formatDate(time, rules.dateFormat), formatDate(time, 'YYYY-MM-DD')].map(name => name.toLowerCase())
    if (names.some(name => rules.includes.includes(name))) return false
    return byWeekday[new Date(time).getUTCDay()]! || names.some(name => rules.excludes.includes(name))
  }
}

/** How many days of every week are excluded; undefined if dates take part, then the weeks differ. */
function excludedPerWeek(rules: DateRules): number | undefined {
  if (!onlyWeekdays(rules)) return undefined
  return WEEKDAY_NAMES.filter((_, weekday) => weekdayExcluded(rules, weekday)).length
}

/** Where a task ends: `end` for what follows it, `shown` for the bar. */
export interface Extended {
  end: number
  shown: number
}

/**
 * The end of a task of the given start and end, pushed back for every excluded
 * day after the start day it covers, as Mermaid does. Mermaid's `renderEndTime`
 * is the end as it stood before the run of excluded days at the very end began,
 * so the bar stops after the last working day; a weekend inside the bar does not.
 */
export function extendOverExcluded(rules: DateRules, start: number, end: number): Extended {
  if (rules.excludes.length === 0) return { end, shown: end }
  const limit = end + MAX_GROWTH_DAYS * DAY
  const excludedDay = dayTest(rules)
  const perWeek = excludedPerWeek(rules)
  let last = end
  let shown: number | undefined
  let excluded = false
  for (let day = start + DAY; day <= last && last < limit; day += DAY) {
    checkBudget()
    if (perWeek !== undefined && perWeek < 7) {
      // Whole weeks inside the task each push the end by the same number of days.
      const weeks = wholeWeeksInside(day, last, limit, perWeek)
      if (weeks > 0) {
        last += weeks * perWeek * DAY
        day += weeks * 7 * DAY
        excluded = excludedDay(day - DAY)
      }
    }
    if (!excluded) shown = last
    excluded = excludedDay(day)
    if (excluded) last += DAY
  }
  return { end: last, shown: shown ?? last }
}

/** How many whole weeks from `day` on lie inside the task ending at `last`, keeping a week in hand, and stay below `limit` when each pushes the end. */
function wholeWeeksInside(day: number, last: number, limit: number, perWeek: number): number {
  const daysInside = Math.floor((last - day) / DAY) + 1
  const weeks = Math.floor(daysInside / 7) - 1
  const room = perWeek === 0 ? weeks : Math.floor((limit - last) / (perWeek * DAY)) - 1
  return Math.max(0, Math.min(weeks, room))
}
