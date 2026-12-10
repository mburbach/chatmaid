// ============================================================================
// Stadium (pill) shape renderer — special parentheses-based rendering
// ============================================================================
//
// Stadium has unique rendering: single-line is inline `(Label)`, multi-line
// uses parentheses or rounded corners. This differs from other shapes that
// use corner decorators with box lines.

import type { Canvas } from '../../../core/types.js'
import { mkCanvas } from '../../../core/canvas.js'
import { splitLines } from '../../../core/multiline-draw.js'
import { drawCenteredLabel } from './label-center.js'
import type { ShapeRenderer, ShapeDimensions, ShapeRenderOptions } from './types.js'
import { getBoxAttachmentPoint } from './rectangle.js'

/** Multi-row stadium with rounded corners (unicode). */
function drawRoundedStadiumFrame(canvas: Canvas, width: number, height: number, hChar: string): void {
  canvas[0]![0] = '╭'
  for (let x = 1; x < width - 1; x++) canvas[x]![0] = hChar
  canvas[width - 1]![0] = '╮'

  for (let y = 1; y < height - 1; y++) {
    canvas[0]![y] = '│'
    canvas[width - 1]![y] = '│'
  }

  canvas[0]![height - 1] = '╰'
  for (let x = 1; x < width - 1; x++) canvas[x]![height - 1] = hChar
  canvas[width - 1]![height - 1] = '╯'
}

/** Multi-row stadium ASCII — parentheses on all sides. */
function drawParenthesisStadiumFrame(canvas: Canvas, width: number, height: number, hChar: string): void {
  for (let y = 0; y < height; y++) {
    canvas[0]![y] = '('
    canvas[width - 1]![y] = ')'
  }
  for (let x = 1; x < width - 1; x++) {
    canvas[x]![0] = hChar
    canvas[x]![height - 1] = hChar
  }
}

/**
 * Stadium (pill) shape renderer.
 *
 * Single-line:  ( Label )
 *
 * Multi-line unicode:
 *   ╭──────────╮
 *   │  Label   │
 *   ╰──────────╯
 *
 * Multi-line ASCII:
 *   (----------)
 *   (  Label   )
 *   (----------)
 */
export const stadiumRenderer: ShapeRenderer = {
  getDimensions(label: string, options: ShapeRenderOptions): ShapeDimensions {
    const lines = splitLines(label)
    const maxLineWidth = Math.max(...lines.map(l => l.length), 0)
    const lineCount = lines.length

    const innerWidth = 2 * options.padding + maxLineWidth
    const width = innerWidth + 4  // Extra for rounded ends
    const innerHeight = lineCount + 2 * options.padding
    const height = Math.max(innerHeight + 2, 3)

    return {
      width,
      height,
      labelArea: {
        x: 2 + options.padding,
        y: 1 + options.padding,
        width: maxLineWidth,
        height: lineCount,
      },
      gridColumns: [2, innerWidth, 2],
      gridRows: [1, innerHeight, 1],
    }
  },

  render(label: string, dimensions: ShapeDimensions, options: ShapeRenderOptions): Canvas {
    const { width, height } = dimensions
    const canvas = mkCanvas(width - 1, height - 1)
    const hChar = options.useAscii ? '-' : '─'

    if (height === 3) {
      // Single row pill: (  Label  )
      const centerY = Math.floor(height / 2)
      canvas[0]![centerY] = '('
      canvas[width - 1]![centerY] = ')'
    } else if (!options.useAscii) {
      drawRoundedStadiumFrame(canvas, width, height, hChar)
    } else {
      drawParenthesisStadiumFrame(canvas, width, height, hChar)
    }

    // Center the label
    drawCenteredLabel(canvas, label, width, height,
      { minXExclusive: 0, maxXExclusive: width - 1, minYExclusive: -1, maxYExclusive: height })

    return canvas
  },

  getAttachmentPoint: getBoxAttachmentPoint,
}
