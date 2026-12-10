// ============================================================================
// ER diagrams — entity boxes
//
// Each entity is a 2-section box (header | attributes). This file builds the
// text of the sections and computes the size drawMultiBox gives the box.
// ============================================================================

import type { ErEntity, ErAttribute } from './types.js'
import { splitLines } from '../../core/multiline-draw.js'

/** Format an attribute line: "PK type name" or "FK type name" etc. */
function formatAttribute(attr: ErAttribute): string {
  const keyStr = attr.keys.length > 0 ? attr.keys.join(',') + ' ' : '   '
  return `${keyStr}${attr.type} ${attr.name}`
}

/** Build sections for an entity box: [header], [attributes] */
export function buildEntitySections(entity: ErEntity): string[][] {
  // Support multi-line entity names
  const header = splitLines(entity.label)
  const attrs = entity.attributes.map(formatAttribute)
  if (attrs.length === 0) return [header]
  return [header, attrs]
}

/** Width and height of the box drawMultiBox draws for these sections. */
export function boxSize(sections: string[][]): { width: number; height: number } {
  let maxTextW = 0
  for (const section of sections) {
    for (const line of section) maxTextW = Math.max(maxTextW, line.length)
  }
  let totalLines = 0
  for (const section of sections) totalLines += Math.max(section.length, 1)
  return {
    width: maxTextW + 4, // 2 border + 2 padding
    height: totalLines + (sections.length - 1) + 2,
  }
}

/**
 * Sections of a box widened to `width`: the header lines are centered in the
 * new inner width, so the name stays in the middle (an odd rest widens the
 * box by one column). Narrower or equal widths
 * leave the sections as they are.
 */
export function widenSections(sections: string[][], width: number): string[][] {
  if (boxSize(sections).width >= width) return sections
  const [header, ...rest] = sections
  // The widest header line gets the same room on both sides: one column more if need be.
  const widest = Math.max(...header!.map(line => line.length))
  const textWidth = width - 4 + ((width - 4 - widest) % 2)
  const centered = header!.map(line => ' '.repeat(Math.floor((textWidth - line.length) / 2)) + line)
  // One line must be as wide as the text area, or the box would stay narrow.
  centered[0] = centered[0]!.padEnd(textWidth)
  return [centered, ...rest]
}

/**
 * Rows (counted from the top edge) where a box has a side wall: every text
 * row, but not the top and bottom edge and not the lines between sections.
 */
export function wallRows(sections: string[][]): Set<number> {
  const rows = new Set<number>()
  let y = 1
  for (const section of sections) {
    for (let i = 0; i < Math.max(section.length, 1); i++) rows.add(y++)
    y++
  }
  return rows
}
