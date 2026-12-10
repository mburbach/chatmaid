// ============================================================================
// Gantt parser
//
// Parses Mermaid gantt syntax into a typed Gantt.
//
//   gantt
//   title Text
//   dateFormat YYYY-MM-DD          axisFormat %d.%m.      tickInterval 1week
//   excludes weekends | monday | 2024-01-01      includes 2024-01-01
//   inclusiveEndDates              weekend friday
//   section Name
//   Task : [tags,] [id,] [start,] end
//
// Lines about accessibility, clicks, the display mode, the weekday and the
// today marker are read and ignored. A line that cannot be understood, a date
// that is none and a task that refers to an id nobody has leave the task out
// with a warning.
// ============================================================================

import type { Gantt } from './types.js'
import { checkBudget } from '../../core/budget.js'
import { runHandlers, type LineHandler } from '../../core/line-handlers.js'
import { DIRECTIVE_HANDLERS } from './directives.js'
import { handleTask } from './task-line.js'
import { resolveTasks } from './resolve.js'
import type { ParseState, Warn } from './parse-state.js'
import { report } from './parse-state.js'

export type { Warn } from './parse-state.js'

const DEFAULT_DATE_FORMAT = 'YYYY-MM-DD'

/** Parse a Mermaid gantt from preprocessed lines (trimmed, no comments). */
export function parseGantt(lines: string[], warn?: Warn): Gantt {
  const [, ...body] = lines
  const state: ParseState = {
    gantt: { title: undefined, sections: [], tasks: [], axisFormat: undefined, tickInterval: undefined },
    rules: { dateFormat: DEFAULT_DATE_FORMAT, inclusiveEndDates: false, excludes: [], includes: [], weekendStart: 6 },
    drafts: [],
    section: undefined,
    anonymous: 0,
    inDescription: false,
    lineIndex: 0,
    warn,
  }
  body.forEach((line, i) => {
    checkBudget()
    state.lineIndex = i + 1
    if (!runHandlers(LINE_HANDLERS, line, state)) report(state, `Line not understood, left out: "${line}"`)
  })
  state.gantt.tasks = resolveTasks(state.drafts, state.rules, warn)
  return state.gantt
}

function handleSection(line: string, state: ParseState): boolean {
  const name = /^section\s+(.+)$/i.exec(line)?.[1]
  if (name === undefined) return false
  state.gantt.sections.push(name.trim())
  state.section = state.gantt.sections.length - 1
  return true
}

/** Order matters: the first handler that recognises the line wins. */
const LINE_HANDLERS: LineHandler<ParseState>[] = [
  ...DIRECTIVE_HANDLERS,
  handleSection,
  handleTask,
]
