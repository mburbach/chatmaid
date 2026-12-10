// ============================================================================
// Mindmap color roles
//
// Each main branch has its own block slot for its lines and texts, in the
// order of the source. The root box is a frame around plain text, and the
// joints that belong to no branch are plain lines.
// ============================================================================

import type { Role } from '../../core/picture.js'

export const TEXT_ROLE: Role = 'text'
export const BOX_ROLE: Role = 'border'
export const JOINT_ROLE: Role = 'line'

/** The role of the main branch at `index`. */
export function branchRole(index: number): Role {
  return `block-${index}`
}
