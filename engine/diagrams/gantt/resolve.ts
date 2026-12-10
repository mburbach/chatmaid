// ============================================================================
// Gantt dates
//
// Works out the start and end of every draft. A task may start after a task
// further down the source, so the drafts are worked off in rounds: a draft
// whose predecessors have no dates yet waits for the next round. What cannot
// be worked out is left out with a warning at its line.
// ============================================================================

import { DAY } from './calendar.js'
import type { Draft } from './draft.js'
import type { DateRules, Task } from './types.js'
import { parseDate } from './date-format.js'
import { addDuration } from './duration.js'
import { extendOverExcluded } from './excludes.js'
import type { Warn } from './parse-state.js'
import { checkBudget } from '../../core/budget.js'
import { clip } from '../../core/clip.js'

/** The outcome of one step: a value, a wait for a task that has no dates yet, or a reason to give up. */
type Step<T> = { value: T } | { wait: true } | { error: string }

interface Context {
  rules: DateRules
  /** The drafts by id; with the same id twice the later one is meant. */
  byId: Map<string, Draft>
  /** The result per draft: the task, or null for a draft that was left out. */
  results: Map<Draft, Task | null>
}

const WAIT = { wait: true } as const

/** The tasks of the drafts, or why they cannot be had yet. */
function tasksOfDrafts(ctx: Context, drafts: Draft[]): Step<Task[]> {
  const tasks: Task[] = []
  for (const draft of drafts) {
    const result = ctx.results.get(draft)
    if (result === null) return { error: `Task "${clip(draft.id)}" has no dates, so nothing can follow it` }
    if (result === undefined) return WAIT
    tasks.push(result)
  }
  return { value: tasks }
}

/** The tasks that the ids name, or why they cannot be had yet. */
function tasksOf(ctx: Context, ids: string[]): Step<Task[]> {
  const unknown = ids.find(id => !ctx.byId.has(id))
  if (unknown !== undefined) return { error: `Unknown task id "${clip(unknown)}"` }
  return tasksOfDrafts(ctx, ids.map(id => ctx.byId.get(id)!))
}

function startOf(ctx: Context, draft: Draft): Step<number> {
  const { start } = draft
  if (start.kind === 'date') {
    const time = parseDate(start.text, ctx.rules.dateFormat)
    return time === undefined ? { error: `Invalid date "${clip(start.text)}" for the date format ${ctx.rules.dateFormat}` } : { value: time }
  }
  if (start.kind === 'previous' && start.draft === undefined) return { error: 'The first task needs a start date' }
  const found = start.kind === 'after' ? tasksOf(ctx, start.ids) : tasksOfDrafts(ctx, [start.draft!])
  return 'value' in found ? { value: Math.max(...found.value.map(task => task.end)) } : found
}

/** The end of a task that starts at `start`, and whether it was given as a date. */
function endOf(ctx: Context, draft: Draft, start: number): Step<{ time: number; fixed: boolean }> {
  const until = /^until\s+([\w -]+)$/.exec(draft.end)?.[1]
  if (until !== undefined) {
    const found = tasksOf(ctx, until.split(' ').filter(id => id !== ''))
    return 'value' in found ? { value: { time: Math.min(...found.value.map(task => task.start)), fixed: false } } : found
  }
  const date = parseDate(draft.end, ctx.rules.dateFormat)
  if (date !== undefined) {
    return { value: { time: ctx.rules.inclusiveEndDates ? date + DAY : date, fixed: parseDate(draft.end, 'YYYY-MM-DD') !== undefined } }
  }
  const time = addDuration(start, draft.end)
  return time === undefined
    ? { error: `"${clip(draft.end)}" is neither a date in the format ${ctx.rules.dateFormat} nor a duration such as 3d` }
    : { value: { time, fixed: false } }
}

function resolveDraft(ctx: Context, draft: Draft): Step<Task> {
  const start = startOf(ctx, draft)
  if (!('value' in start)) return start
  const end = endOf(ctx, draft, start.value)
  if (!('value' in end)) return end
  const { time, fixed } = end.value
  const { end: last, shown } = fixed ? { end: time, shown: time } : extendOverExcluded(ctx.rules, start.value, time)
  const { name, section, done, active, crit, milestone } = draft
  const at = start.value
  return { value: { name, section, done, active, crit, milestone, start: at, end: Math.max(last, at), shown: Math.max(shown, at) } }
}

/** One round over the drafts still open; true if at least one of them got its result. */
function workOff(ctx: Context, open: Set<Draft>, warn: Warn): boolean {
  let progress = false
  for (const draft of open) {
    checkBudget()
    const step = resolveDraft(ctx, draft)
    if ('wait' in step) continue
    open.delete(draft)
    progress = true
    if ('error' in step) warn?.(`${step.error}, task "${clip(draft.name)}" left out`, draft.lineIndex)
    ctx.results.set(draft, 'value' in step ? step.value : null)
  }
  return progress
}

/** The tasks of the drafts in source order, without those that could not be dated. */
export function resolveTasks(drafts: Draft[], rules: DateRules, warn: Warn): Task[] {
  const ctx: Context = { rules, byId: new Map(drafts.map(draft => [draft.id, draft])), results: new Map() }
  const open = new Set(drafts)
  while (open.size > 0 && workOff(ctx, open, warn));
  for (const draft of open) warn?.(`Task "${clip(draft.name)}" waits for a task that never gets a date (circular reference), left out`, draft.lineIndex)
  return drafts.flatMap(draft => ctx.results.get(draft) ?? [])
}
