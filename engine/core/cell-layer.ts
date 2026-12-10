// ============================================================================
// A blank layer over a canvas that keeps only the cells drawn on it.
//
// The parts of an edge (line, corners, arrowheads, connectors) are drawn on
// layers of their own and merged in a fixed order (see flowchart/draw.ts).
// A layer as a blank canvas of picture size cost the whole picture area per
// part of every edge, so a long chain drew in quadratic time. A CellLayer
// costs only the cells drawn on it and yields the same DrawnCells as
// drawnCells() of such a canvas.
// ============================================================================

import type { Canvas } from './types.js'
import { checkPictureSize, noteCanvasCells } from './budget.js'
import { drawnCells, mkCanvas, type DrawnCell, type DrawnCells } from './canvas.js'

export class CellLayer {
  private readonly writes: DrawnCell[] = []
  /** False once a write left the canvas: then the cells come from a real canvas, as before. */
  private inside = true

  private readonly maxX: number
  private readonly maxY: number

  private constructor(maxX: number, maxY: number) {
    checkPictureSize(maxX + 1, maxY + 1)
    this.maxX = maxX
    this.maxY = maxY
  }

  /** A blank layer with the size of `canvas`, like copyCanvas. */
  static over(canvas: Canvas): CellLayer {
    return new CellLayer(canvas.length - 1, (canvas[0]?.length ?? 1) - 1)
  }

  /**
   * Draws `c` at (x, y); a later write to the same cell wins.
   * A write outside the canvas is only noted here: it fails, as on a real canvas, when cells() replays it.
   */
  set(x: number, y: number, c: string): void {
    this.writes.push({ x, y, c })
    if (!this.holds(x) || !this.holdsRow(y)) this.inside = false
  }

  /** The drawn cells, column by column, and the size of the layer: what drawnCells() gives for the same canvas. */
  cells(): DrawnCells {
    noteCanvasCells(this.writes.length, 1)
    if (!this.inside) return drawnCells(this.replayed())
    return { cells: this.lastWrites(), maxX: this.maxX, maxY: this.maxY }
  }

  private holds(x: number): boolean {
    return Number.isInteger(x) && x >= 0 && x <= this.maxX
  }

  private holdsRow(y: number): boolean {
    return Number.isInteger(y) && y >= 0 && y <= this.maxY
  }

  /** The last write of every cell that is not blank, sorted by column, then row. */
  private lastWrites(): DrawnCell[] {
    const last = new Map<number, DrawnCell>()
    for (const write of this.writes) last.set(write.x * (this.maxY + 1) + write.y, write)
    return [...last.values()]
      .filter(cell => cell.c !== ' ')
      .sort((a, b) => a.x - b.x || a.y - b.y)
  }

  /** The writes drawn on a real canvas of the layer's size, for writes outside it (they behave as they always did). */
  private replayed(): Canvas {
    const canvas = mkCanvas(this.maxX, this.maxY)
    for (const { x, y, c } of this.writes) canvas[x]![y] = c
    return canvas
  }
}
