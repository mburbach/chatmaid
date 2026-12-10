// ============================================================================
// Gantt directives
//
// The lines that are no tasks: title, date and axis settings, excluded days.
// Lines about accessibility, links, the display and the today marker mean
// nothing in a text picture and are left out without a message.
// ============================================================================

import type { LineHandler } from '../../core/line-handlers.js'
import type { ParseState } from './parse-state.js'

/** A handler for `keyword value`; `apply` gets the value, trimmed. */
function directive(keyword: string, apply: (value: string, state: ParseState) => void): LineHandler<ParseState> {
  const pattern = new RegExp(`^${keyword}\\s+(.+)$`, 'i')
  return (line, state) => {
    const value = pattern.exec(line)?.[1]
    if (value === undefined) return false
    apply(value.trim(), state)
    return true
  }
}

/** A handler for lines that carry nothing for the picture. */
function ignored(pattern: RegExp): LineHandler<ParseState> {
  return line => pattern.test(line)
}

/** Lower-case words of a list separated by blanks or commas. */
function words(value: string): string[] {
  return value.toLowerCase().split(/[\s,]+/).filter(word => word !== '')
}

function addTo(list: string[], value: string): void {
  for (const word of words(value)) if (!list.includes(word)) list.push(word)
}

/** An `accDescr { … }` block runs over several lines until its closing brace. */
const handleDescriptionBlock: LineHandler<ParseState> = (line, state) => {
  if (state.inDescription) {
    state.inDescription = !line.includes('}')
    return true
  }
  if (!/^accDescr\s*\{/i.test(line)) return false
  state.inDescription = !line.includes('}')
  return true
}

/** The weekend is two days from `weekend friday` (Friday, Saturday) or from Saturday on. */
const handleWeekend: LineHandler<ParseState> = (line, state) => {
  const day = /^weekend\s+(friday|saturday)\s*$/i.exec(line)?.[1]
  if (day === undefined) return false
  state.rules.weekendStart = day.toLowerCase() === 'friday' ? 5 : 6
  return true
}

export const DIRECTIVE_HANDLERS: LineHandler<ParseState>[] = [
  handleDescriptionBlock,
  directive('title', (value, state) => { state.gantt.title = value }),
  directive('dateFormat', (value, state) => { state.rules.dateFormat = value }),
  directive('axisFormat', (value, state) => { state.gantt.axisFormat = value }),
  directive('tickInterval', (value, state) => { state.gantt.tickInterval = value }),
  directive('excludes', (value, state) => addTo(state.rules.excludes, value)),
  directive('includes', (value, state) => addTo(state.rules.includes, value)),
  handleWeekend,
  (line, state) => {
    if (!/^inclusiveEndDates\s*$/i.test(line)) return false
    state.rules.inclusiveEndDates = true
    return true
  },
  ignored(/^weekday\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*$/i),
  ignored(/^(todayMarker|displayMode)\s+\S/i),
  ignored(/^topAxis\s*$/i),
  ignored(/^(accTitle|accDescr)\s*:/i),
  // `click id href "url"`, `click id call fn()` and `click id "url"`
  ignored(/^click\s+\S+\s+(href\b|call\b|")/i),
]
