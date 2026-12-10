// ============================================================================
// Sequence diagram actor box
//
// Size and position of the box that shows an actor: at the top and bottom of
// the diagram, or in the middle of it where a `create` message makes one.
// ============================================================================

import { maxLineWidth, lineCount } from '../../core/multiline-draw.js'

/** Space between the text of an actor box and its border. */
export const BOX_PAD = 1

export function actorBoxWidth(label: string): number {
  return maxLineWidth(label) + 2 * BOX_PAD + 2
}

/** Rows of the box: the label lines and the top and bottom border. */
export function actorBoxHeight(label: string): number {
  return lineCount(label) + 2
}

/** Columns of the left and right border of a box centered on column `cx`. */
export function actorBoxBounds(label: string, cx: number): { left: number; right: number } {
  const width = actorBoxWidth(label)
  const left = cx - Math.floor(width / 2)
  return { left, right: left + width - 1 }
}
