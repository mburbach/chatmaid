// ============================================================================
// Mindmap drawing
//
// Writes the cells of each row one after the other onto the canvas.
// ============================================================================

import type { Picture } from '../../core/picture.js'
import { LineCanvas } from '../../core/line-canvas.js'
import { rowWidth, type Row } from './cells.js'

/** Write the cells of a row from x = 0 to the right; blanks leave what is there. */
function drawRow(canvas: LineCanvas, row: Row, y: number): void {
  let x = 0
  for (const cell of row) {
    for (const char of cell.text) {
      if (char !== ' ') canvas.set(x, y, char, cell.role)
      x++
    }
  }
}

export function drawMindmap(rows: Row[]): Picture {
  const canvas = new LineCanvas(Math.max(...rows.map(rowWidth)), rows.length)
  rows.forEach((row, y) => drawRow(canvas, row, y))
  return canvas.toPicture()
}
