// ============================================================================
// Timeline color roles
//
// A section colors its bracket (or header line), its time points and their
// dots with one block slot. Time points outside any section, or in a
// timeline without sections, take the slot of their own position instead.
// ============================================================================

import type { Role } from '../../core/picture.js'
import type { Timeline } from './types.js'

/**
 * The role of the time point at `index` and its dot. In a timeline with
 * sections, a time point before the first section takes the slot after the
 * last section; without sections each time point takes the slot of its position.
 */
export function periodRole(timeline: Timeline, index: number): Role {
  const { section } = timeline.periods[index]!
  if (section !== undefined) return `block-${section}`
  return `block-${timeline.sections.length > 0 ? timeline.sections.length : index}`
}

/** The role of a section's bracket or header line. */
export function sectionRole(section: number): Role {
  return `block-${section}`
}
