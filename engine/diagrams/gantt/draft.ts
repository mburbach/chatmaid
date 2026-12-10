// ============================================================================
// Gantt drafts
//
// A task as the source says it, before any date is worked out: its start
// and end are still wishes (`after a`, `until b`, `3d`). Tasks may refer to
// tasks that come later in the source, so the dates are worked out once all
// lines are read (resolve.ts).
// ============================================================================

export type StartSpec =
  | { kind: 'date'; text: string }
  | { kind: 'after'; ids: string[] }
  /** Starts where the task before it ends; undefined for the first task. */
  | { kind: 'previous'; draft: Draft | undefined }

export interface Draft {
  name: string
  section: number | undefined
  id: string
  done: boolean
  active: boolean
  crit: boolean
  milestone: boolean
  start: StartSpec
  /** A date, a duration or `until id`, as written. */
  end: string
  /** Index of the line in the parsed lines, for messages. */
  lineIndex: number
}
