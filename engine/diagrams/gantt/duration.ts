// ============================================================================
// Gantt durations
//
// `3d`, `1.5h`, `2w`: a number, also with a decimal point, and a unit. As in
// Mermaid (dayjs) days, weeks, months and years are whole: a fraction rounds.
// ============================================================================

import { DAY, HOUR, MINUTE, SECOND, addMonths } from './calendar.js'

const DURATION = /^(\d+(?:\.\d+)?)(ms|[Mdhmswy])$/

/** The moment `text` after `time`, undefined if `text` is no duration. */
export function addDuration(time: number, text: string): number | undefined {
  const match = DURATION.exec(text)
  if (!match) return undefined
  const value = Number(match[1])
  switch (match[2]) {
    case 'ms': return time + value
    case 's': return time + value * SECOND
    case 'm': return time + value * MINUTE
    case 'h': return time + value * HOUR
    case 'd': return time + Math.round(value) * DAY
    case 'w': return time + Math.round(value * 7) * DAY
    case 'M': return addMonths(time, Math.round(value))
    default: return addMonths(time, Math.round(value) * 12)
  }
}
