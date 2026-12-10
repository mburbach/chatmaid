// ============================================================================
// Gantt ticks
//
// The marks of the time axis. The tick interval is the smallest of a fixed
// list at which every label has a blank before the next one; a wish of the
// author (`tickInterval 1week`) is used when it fits.
// ============================================================================

import { DAY, HOUR, MINUTE, SECOND, monthStart } from './calendar.js'
import type { Scale } from './scale.js'
import { formatAxis } from './strftime.js'

/** Ticks past this number can never fit side by side, so the search stops. */
const MAX_TICKS = 500

/** A step of fixed length, or a number of whole months. */
type Interval = { ms: number } | { months: number }

export interface Tick {
  column: number
  label: string
}

const DAY_INTERVALS: Interval[] = [
  { ms: DAY }, { ms: 2 * DAY }, { ms: 7 * DAY }, { ms: 14 * DAY }, { months: 1 }, { months: 3 }, { months: 12 },
]
const HOUR_INTERVALS: Interval[] = [1, 2, 3, 6, 12].map(hours => ({ ms: hours * HOUR }))

const UNIT_MS: Record<string, number> = {
  millisecond: 1, second: SECOND, minute: MINUTE, hour: HOUR, day: DAY, week: 7 * DAY,
}

/** The interval of `tickInterval` (`2week`), undefined if it is none. */
function wishedInterval(text: string | undefined): Interval | undefined {
  const match = /^([1-9]\d*)(millisecond|second|minute|hour|day|week|month)$/.exec(text ?? '')
  if (!match) return undefined
  const count = Number(match[1])
  return match[2] === 'month' ? { months: count } : { ms: count * UNIT_MS[match[2]!]! }
}

/** The moments of the ticks: the start of the axis, then one step after the other up to its end. */
function tickTimes(scale: Scale, interval: Interval): number[] {
  const times = [scale.origin]
  for (let step = 1; ; step++) {
    const time = 'ms' in interval ? scale.origin + step * interval.ms : monthStart(scale.origin, step * interval.months)
    if (time > scale.last || times.length >= MAX_TICKS) return times
    times.push(time)
  }
}

function ticksAt(scale: Scale, interval: Interval, format: string): Tick[] {
  return tickTimes(scale, interval).map(time => ({ column: scale.column(time), label: formatAxis(time, format) }))
}

/** Does every label end at least one blank before the next tick? */
function fits(ticks: Tick[]): boolean {
  return ticks.every((tick, i) => i === ticks.length - 1 || ticks[i + 1]!.column - tick.column >= [...tick.label].length + 1)
}

/** The format of the labels; hours need the time of day to tell the ticks apart. */
function formatOf(scale: Scale, axisFormat: string | undefined): string {
  return axisFormat ?? (scale.hours ? '%H:%M' : '%Y-%m-%d')
}

export function chooseTicks(scale: Scale, axisFormat: string | undefined, tickInterval: string | undefined): Tick[] {
  const format = formatOf(scale, axisFormat)
  const wished = wishedInterval(tickInterval)
  if (wished) {
    const ticks = ticksAt(scale, wished, format)
    if (fits(ticks)) return ticks
  }
  const candidates = scale.hours ? HOUR_INTERVALS : DAY_INTERVALS
  let ticks: Tick[] = []
  for (const interval of candidates) {
    ticks = ticksAt(scale, interval, format)
    if (fits(ticks)) break
  }
  return ticks
}
