// ============================================================================
// Gantt color roles
//
// A section colors its name and the bars and milestones under it with one
// block slot; tasks without a section use slot 0. Critical tasks stand out,
// done bars are calm, the axis and its grid are the frame of the picture.
// ============================================================================

import type { Role } from '../../core/picture.js'
import type { Task } from './types.js'

export const TEXT_ROLE: Role = 'text'
export const AXIS_ROLE: Role = 'border'

/** The role of the section at `index`; no section has the first slot. */
export function sectionRole(index: number | undefined): Role {
  return `block-${index ?? 0}`
}

/** The role of the bar or milestone of a task. */
export function taskRole(task: Task): Role {
  if (task.crit) return 'arrow'
  if (task.done && !task.milestone) return 'line'
  return sectionRole(task.section)
}
