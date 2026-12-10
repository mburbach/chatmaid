// ============================================================================
// Gantt task lines
//
//   Name : [done|active|crit|milestone ...,] [id,] [start,] end-or-duration
//
// One value is the end or duration and the task starts where the task before
// it ends, two are start and end, three are id, start and end. The start is a
// date or `after id [id ...]`, the end a date, a duration or `until id`.
// ============================================================================

import type { LineHandler } from '../../core/line-handlers.js'
import type { Draft, StartSpec } from './draft.js'
import { report, type ParseState } from './parse-state.js'

const TAGS = ['done', 'active', 'crit', 'milestone', 'vert'] as const
type Tag = (typeof TAGS)[number]

const AFTER = /^after\s+([\w -]+)$/

/** Take the tags off the front of the values. */
function takeTags(values: string[]): Set<Tag> {
  const found = new Set<Tag>()
  while (values.length > 0 && (TAGS as readonly string[]).includes(values[0]!.toLowerCase())) {
    found.add(values.shift()!.toLowerCase() as Tag)
  }
  return found
}

function startSpec(text: string, previous: Draft | undefined): StartSpec {
  const ids = AFTER.exec(text)?.[1]
  if (ids !== undefined) return { kind: 'after', ids: ids.split(' ').filter(id => id !== '') }
  return text === '' ? { kind: 'previous', draft: previous } : { kind: 'date', text }
}

/** The id, start and end of the values left after the tags; undefined if their number does not fit. */
function readValues(values: string[], state: ParseState): { id: string; start: StartSpec; end: string } | undefined {
  const previous = state.drafts.at(-1)
  const anonymousId = () => `task${++state.anonymous}`
  switch (values.length) {
    case 1: return { id: anonymousId(), start: { kind: 'previous', draft: previous }, end: values[0]! }
    case 2: return { id: anonymousId(), start: startSpec(values[0]!, previous), end: values[1]! }
    case 3: return { id: values[0]!, start: startSpec(values[1]!, previous), end: values[2]! }
    default: return undefined
  }
}

export const handleTask: LineHandler<ParseState> = (line, state) => {
  const colon = line.indexOf(':')
  if (colon <= 0) return false
  const name = line.slice(0, colon).trim()
  const values = line.slice(colon + 1).split(',').map(value => value.trim())
  const tags = takeTags(values)
  const read = readValues(values, state)
  if (!read) {
    report(state, `Task "${name}" needs an end or a duration, optionally an id and a start before it: "${line}"`)
    return true
  }
  if (tags.has('vert')) return true
  if (state.drafts.some(draft => draft.id === read.id)) report(state, `Task id "${read.id}" is used twice`)
  state.drafts.push({
    name,
    section: state.section,
    ...read,
    done: tags.has('done'),
    active: tags.has('active'),
    crit: tags.has('crit'),
    milestone: tags.has('milestone'),
    lineIndex: state.lineIndex,
  } satisfies Draft)
  return true
}
