// ============================================================================
// ASCII renderer — the frame lines of subgraphs in the grid
//
// A subgraph frame is part of the grid: it has a line (a column or a row) of
// its own on every side, and one line of padding between the frame and the
// boxes inside. The frame lines are put into the grid after the nodes are
// placed (see grid-frame-lines.ts) and keep a fixed size of one character.
// This file holds the result and answers where the frames are: which line is
// a frame line, which cells lie on a frame border, and where the free lines
// between two blocks begin and end.
// ============================================================================

import type { AsciiSubgraph, GridCoord } from './graph-types.js'

export type FrameAxis = 'x' | 'y'

/** What a frame line is: the line of the frame itself or the padding line inside it. */
export type FrameLineRole = 'frame' | 'pad'

/** A column or row of the grid that belongs to the frames of one nesting level. */
export interface FrameLine {
  axis: FrameAxis
  index: number
  role: FrameLineRole
}

/** The rectangle of a frame as grid indices of its four frame lines, both ends included. */
export interface FrameRect {
  frame: AsciiSubgraph
  x0: number
  x1: number
  y0: number
  y1: number
}

/** Where on the border of a frame a cell lies: along a horizontal or vertical side, or on a corner. */
export type FrameCellKind = 'horizontal' | 'vertical' | 'corner'

/** A cell on the border of one frame. */
export interface BorderCell {
  kind: FrameCellKind
  frame: AsciiSubgraph
}

export class FrameGrid {
  /** A grid without frames. */
  static readonly EMPTY = new FrameGrid([], [])

  private readonly lines = new Map<string, FrameLine>()
  private readonly rects = new Map<AsciiSubgraph, FrameRect>()
  /** Border and padding cells by cell, one lookup for both: the search asks for them at every step. */
  private readonly cells = new Map<number, { borders: BorderCell[]; pads: BorderCell[] }>()

  /** Rows inside the top of a frame that hold the further lines of its title (see frame-title-lines.ts). */
  private readonly titleRows: ReadonlySet<number>

  constructor(lines: FrameLine[], rects: FrameRect[], titleRows: ReadonlySet<number> = new Set()) {
    this.titleRows = titleRows
    for (const line of lines) this.lines.set(lineKey(line.axis, line.index), line)
    for (const rect of rects) {
      this.rects.set(rect.frame, rect)
      this.addRing(rect, 'borders')
      this.addRing({ ...rect, x0: rect.x0 + 1, x1: rect.x1 - 1, y0: rect.y0 + 1, y1: rect.y1 - 1 }, 'pads')
    }
  }

  /** The frame line at `index` of the axis, if that line is one. */
  lineAt(axis: FrameAxis, index: number): FrameLine | undefined {
    return this.lines.get(lineKey(axis, index))
  }

  /** Whether the row holds further title lines: the lines that run on it keep to its last character row. */
  isTitleRow(index: number): boolean {
    return this.titleRows.has(index)
  }

  /** The rectangle of the frame, or undefined while the frame lines are not in the grid yet. */
  rectOf(frame: AsciiSubgraph): FrameRect | undefined {
    return this.rects.get(frame)
  }

  /** Whether the cell lies strictly inside the frame: not on its border. */
  isInside(frame: AsciiSubgraph, c: GridCoord): boolean {
    const rect = this.rects.get(frame)
    return rect !== undefined && c.x > rect.x0 && c.x < rect.x1 && c.y > rect.y0 && c.y < rect.y1
  }

  /** Whether there are no frames at all. */
  isEmpty(): boolean {
    return this.rects.size === 0
  }

  /** All frame lines, in the order they were given. */
  allLines(): FrameLine[] {
    return [...this.lines.values()]
  }

  /** All rectangles, in the order the frames were given. */
  allRects(): FrameRect[] {
    return [...this.rects.values()]
  }

  /** Whether the test holds for one of the rectangles; no array is made, for the search's hot path. */
  anyRect(test: (rect: FrameRect) => boolean): boolean {
    for (const rect of this.rects.values()) if (test(rect)) return true
    return false
  }

  /** The frame borders the cell lies on: none for most cells. */
  borderCells(c: GridCoord): BorderCell[] {
    return this.cells.get(cellKey(c))?.borders ?? NONE
  }

  /** The cells of the padding ring just inside the frame borders the cell lies on: none for most cells. */
  padCells(c: GridCoord): BorderCell[] {
    return this.cells.get(cellKey(c))?.pads ?? NONE
  }

  /** The line before the block that starts at `blockStart`, skipping the frame lines: the gap to the block before. */
  gapBefore(axis: FrameAxis, blockStart: number): number {
    let index = blockStart - 1
    while (this.lines.has(lineKey(axis, index))) index--
    return index
  }

  /** The line after the block that ends at `blockEnd`, skipping the frame lines: the gap to the block behind. */
  gapAfter(axis: FrameAxis, blockEnd: number): number {
    let index = blockEnd + 1
    while (this.lines.has(lineKey(axis, index))) index++
    return index
  }

  /** The largest column and row index of a frame line; 0 for a grid without frames. */
  extent(): { maxX: number; maxY: number } {
    let maxX = 0
    let maxY = 0
    for (const rect of this.rects.values()) {
      maxX = Math.max(maxX, rect.x1)
      maxY = Math.max(maxY, rect.y1)
    }
    return { maxX, maxY }
  }

  private addCell(c: GridCoord, frame: AsciiSubgraph, kind: FrameCellKind, which: 'borders' | 'pads'): void {
    const key = cellKey(c)
    const entry = this.cells.get(key) ?? { borders: [], pads: [] }
    if (!entry[which].some(cell => cell.frame === frame)) entry[which].push({ kind, frame })
    this.cells.set(key, entry)
  }

  /** Add the cells of the rectangle's outline to `cells`, each with the side it lies on. */
  private addRing(rect: FrameRect, which: 'borders' | 'pads'): void {
    const put = (c: GridCoord, kind: FrameCellKind) => this.addCell(c, rect.frame, kind, which)
    for (let x = rect.x0; x <= rect.x1; x++) {
      const kind = x === rect.x0 || x === rect.x1 ? 'corner' : 'horizontal'
      put({ x, y: rect.y0 }, kind)
      put({ x, y: rect.y1 }, kind)
    }
    for (let y = rect.y0 + 1; y < rect.y1; y++) {
      put({ x: rect.x0, y }, 'vertical')
      put({ x: rect.x1, y }, 'vertical')
    }
  }
}

const NONE: BorderCell[] = []

/** A number for a cell, unique while neither index reaches 65536: grids are far smaller. */
function cellKey(c: GridCoord): number {
  return c.x * 65536 + c.y
}

function lineKey(axis: FrameAxis, index: number): string {
  return `${axis}${index}`
}
