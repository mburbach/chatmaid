// ============================================================================
// Gantt parse state
//
// What the line handlers share while the lines are read.
// ============================================================================

import type { DateRules, Gantt } from './types.js'
import type { Draft } from './draft.js'

/** Called with the message and the index of the offending line in the parsed lines. */
export type Warn = ((message: string, lineIndex: number) => void) | undefined

export interface ParseState {
  gantt: Gantt
  rules: DateRules
  drafts: Draft[]
  /** Index of the section the next task belongs to. */
  section: number | undefined
  /** Number of tasks without an id so far; they get `task1`, `task2` … as in Mermaid. */
  anonymous: number
  /** Inside an `accDescr { … }` block, whose lines mean nothing here. */
  inDescription: boolean
  lineIndex: number
  warn: Warn
}

export function report(state: ParseState, message: string): void {
  state.warn?.(message, state.lineIndex)
}
