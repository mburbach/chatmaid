// ============================================================================
// Multi-section boxes
//
// Boxes with horizontal dividers between sections, for class and ER diagrams,
// and the role of the characters they are drawn with.
// ============================================================================

import type { Canvas } from './types.js'
import type { Role } from './picture.js'
import { mkCanvas } from './canvas.js'

/** Classify a character from a box drawing as 'border' or 'text'. */
export function classifyBoxChar(ch: string): Role {
  if (/^[┌┐└┘├┤┬┴┼│─╭╮╰╯+\-|]$/.test(ch)) return 'border'
  return 'text'
}


/**
 * Draw a multi-section box with horizontal dividers between sections.
 * Used by class diagrams (header | attributes | methods) and ER diagrams (header | attributes).
 * Each section is an array of text lines to render left-aligned with padding.
 *
 * @param sections - Array of sections, each section is an array of text lines
 * @param useAscii - true for ASCII chars, false for Unicode box-drawing
 * @param padding - horizontal padding inside the box (default 1)
 * @returns A standalone Canvas containing the multi-section box
 */
export function drawMultiBox(
  sections: string[][],
  useAscii: boolean,
  padding: number = 1,
): Canvas {
  const boxWidth = multiBoxWidth(sections, padding)
  const boxHeight = multiBoxHeight(sections)

  const canvas = mkCanvas(boxWidth - 1, boxHeight - 1)
  const chars = multiBoxChars(useAscii)

  drawFrame(canvas, boxWidth, boxHeight, chars)
  drawSections(canvas, sections, boxWidth, padding, chars)

  return canvas
}

/** Box-drawing characters of a multi-section box. */
interface MultiBoxChars {
  hLine: string
  vLine: string
  tl: string
  tr: string
  bl: string
  br: string
  divL: string
  divR: string
}

/** Pick ASCII or Unicode box-drawing characters. */
function multiBoxChars(useAscii: boolean): MultiBoxChars {
  return {
    hLine: useAscii ? '-' : '─',
    vLine: useAscii ? '|' : '│',
    tl: useAscii ? '+' : '┌',
    tr: useAscii ? '+' : '┐',
    bl: useAscii ? '+' : '└',
    br: useAscii ? '+' : '┘',
    divL: useAscii ? '+' : '├',
    divR: useAscii ? '+' : '┤',
  }
}

/** Width: widest line across all sections + 2*padding + 2 border chars. */
function multiBoxWidth(sections: string[][], padding: number): number {
  let maxTextWidth = 0
  for (const section of sections) {
    for (const line of section) {
      maxTextWidth = Math.max(maxTextWidth, line.length)
    }
  }
  const innerWidth = maxTextWidth + 2 * padding
  return innerWidth + 2 // +2 for left/right border
}

/** Height: sum of all section line counts + dividers + 2 border rows. */
function multiBoxHeight(sections: string[][]): number {
  let totalLines = 0
  for (const section of sections) {
    totalLines += Math.max(section.length, 1) // at least 1 row per section
  }
  const numDividers = sections.length - 1
  return totalLines + numDividers + 2 // +2 for top/bottom border
}

/** Draw a horizontal line of `hLine` with the given end characters on row y. */
function drawHorizontalRule(canvas: Canvas, y: number, boxWidth: number, left: string, mid: string, right: string): void {
  canvas[0]![y] = left
  for (let x = 1; x < boxWidth - 1; x++) canvas[x]![y] = mid
  canvas[boxWidth - 1]![y] = right
}

/** Draw top border, bottom border and the left and right borders (full height). */
function drawFrame(canvas: Canvas, boxWidth: number, boxHeight: number, chars: MultiBoxChars): void {
  drawHorizontalRule(canvas, 0, boxWidth, chars.tl, chars.hLine, chars.tr)
  drawHorizontalRule(canvas, boxHeight - 1, boxWidth, chars.bl, chars.hLine, chars.br)

  for (let y = 1; y < boxHeight - 1; y++) {
    canvas[0]![y] = chars.vLine
    canvas[boxWidth - 1]![y] = chars.vLine
  }
}

/** Render the section texts with a divider after each section except the last. */
function drawSections(
  canvas: Canvas,
  sections: string[][],
  boxWidth: number,
  padding: number,
  chars: MultiBoxChars,
): void {
  let row = 1 // current y position (starts after top border)
  for (let s = 0; s < sections.length; s++) {
    const section = sections[s]!
    const lines = section.length > 0 ? section : ['']

    // Draw section text lines
    for (const line of lines) {
      const startX = 1 + padding
      for (let i = 0; i < line.length; i++) {
        canvas[startX + i]![row] = line[i]!
      }
      row++
    }

    // Draw divider after each section except the last
    if (s < sections.length - 1) {
      drawHorizontalRule(canvas, row, boxWidth, chars.divL, chars.hLine, chars.divR)
      row++
    }
  }
}
