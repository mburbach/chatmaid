// ============================================================================
// Pie color roles
//
// Each slice colors its name and its bar with its own block slot, the
// percentages and values are plain text.
// ============================================================================

import type { Role } from '../../core/picture.js'

export const TEXT_ROLE: Role = 'text'

/** The role of the slice at `index` in the order it is drawn. */
export function sliceRole(index: number): Role {
  return `block-${index}`
}
