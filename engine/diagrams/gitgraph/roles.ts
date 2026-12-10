// ============================================================================
// GitGraph color roles
//
// A branch colors its header name, its lane, the links to and from it and
// its commit symbols with one block slot. The slots cycle through the
// palette, so the order of creation decides the color. Tags stand out.
// ============================================================================

import type { Role } from '../../core/picture.js'

/** The role of the branch at `index` (creation order). */
export function branchRole(index: number): Role {
  return `block-${index}`
}

export const TAG_ROLE: Role = 'arrow'
export const LABEL_ROLE: Role = 'text'
