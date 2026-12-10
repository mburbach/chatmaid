// ============================================================================
// Shared label placement for shapes with custom rendering
// ============================================================================

import type { Canvas } from '../../../core/types.js'
import { splitLines } from '../../../core/multiline-draw.js'

/** Cells in which label characters may be written (all four limits are exclusive). */
export interface LabelBounds {
  /** A character is written only if x > minXExclusive */
  minXExclusive: number
  /** ... and x < maxXExclusive */
  maxXExclusive: number
  /** ... and y > minYExclusive */
  minYExclusive: number
  /** ... and y < maxYExclusive */
  maxYExclusive: number
}

/**
 * Center the label (one or more lines) in a canvas of width x height.
 * Characters outside the given bounds are dropped.
 */
export function drawCenteredLabel(
  canvas: Canvas,
  label: string,
  width: number,
  height: number,
  bounds: LabelBounds,
): void {
  const lines = splitLines(label)
  const centerY = Math.floor(height / 2)
  const startY = centerY - Math.floor((lines.length - 1) / 2)

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const textX = Math.floor(width / 2) - Math.floor(line.length / 2)
    for (let j = 0; j < line.length; j++) {
      const x = textX + j
      const y = startY + i
      if (x > bounds.minXExclusive && x < bounds.maxXExclusive
        && y > bounds.minYExclusive && y < bounds.maxYExclusive) {
        canvas[x]![y] = line[j]!
      }
    }
  }
}
