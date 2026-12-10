// ============================================================================
// ASCII renderer — fine lines of the grid
//
// A node block has a main line in the middle and one at each border; the lines
// between them are fine lines (see grid-block.ts). They have no width or
// height of their own. A path crosses them in one step with the main line
// beside them and never turns or runs on them. Distances therefore count main
// lines only, which keeps routes the same as on a grid without fine lines.
//
// A fine line carries the docks beside the middle of a side (see
// node-docks.ts). A search that starts or ends on such a dock opens its fine
// line; once an edge docks there, the line is used: from then on it is a main
// line for every search, and after routing it gets room (see grid-dock-sizes.ts).
// ============================================================================

import type { GridCoord } from './graph-types.js'

/** Whether a fine line lies before the middle line of its block or after it. */
export type FineLineKind = 'before' | 'after'

/** A fine line of one axis: its kind and the other fine line of its block. */
interface FineLine {
  kind: FineLineKind
  partner: number
}

/** The fine lines of one axis, with a cache of how many main lines lie before a line. */
class AxisLines {
  private readonly fine: Map<number, FineLine>
  private readonly used: Set<number>
  private mainBefore = [0]
  private readonly legs = new Set<number>()

  constructor(fine = new Map<number, FineLine>(), used = new Set<number>()) {
    this.fine = fine
    this.used = used
  }

  add(line: number, kind: FineLineKind, partner: number): void {
    this.fine.set(line, { kind, partner })
    this.mainBefore = [0]
  }

  /** Whether a path may only cross the line: a fine line nobody uses. */
  has(line: number): boolean {
    return this.fine.has(line) && !this.used.has(line)
  }

  /**
   * Let a path on the line run near its start instead of in its middle: the
   * leg of a self edge stands next to the box, which leaves the label of the
   * self edge room right of the leg (see self-loop-sizes.ts).
   */
  markLeg(line: number): void {
    this.legs.add(line)
  }

  /** Whether the paths on the line run next to the box (see markLeg). */
  isLeg(line: number): boolean {
    return this.legs.has(line)
  }

  /** The kind of the line if it was made a fine line, used or not. */
  kindOf(line: number): FineLineKind | undefined {
    return this.fine.get(line)?.kind
  }

  /** The other fine line of the block of a fine line: the one as far beyond the middle as this one lies before it. */
  partnerOf(line: number): number | undefined {
    return this.fine.get(line)?.partner
  }

  /** Make a fine line a main line: an edge docks or runs on it. */
  use(line: number): void {
    if (!this.has(line)) return
    this.used.add(line)
    this.mainBefore = [0]
  }

  /** Whether the line is no fine line, or it or the other fine line of its block is used: it has room already. */
  hasRoom(line: number): boolean {
    const fine = this.fine.get(line)
    return !fine || this.used.has(line) || this.used.has(fine.partner)
  }

  /** The used fine lines, each with the other fine line of its block. */
  usedLines(): { line: number; partner: number }[] {
    return [...this.used].map(line => ({ line, partner: this.fine.get(line)!.partner }))
  }

  /** A copy in which the given lines are used as well. */
  opened(lines: number[]): AxisLines {
    const copy = new AxisLines(this.fine, new Set(this.used))
    for (const line of lines) copy.use(line)
    return copy
  }

  /** Number of main lines among the lines 0 .. line-1. */
  private before(line: number): number {
    const counts = this.mainBefore
    while (counts.length <= line) counts.push(counts[counts.length - 1]! + (this.has(counts.length - 1) ? 0 : 1))
    return counts[line]!
  }

  /** Number of main lines entered when walking from `from` to `to`. */
  steps(from: number, to: number): number {
    return to >= from ? this.before(to + 1) - this.before(from + 1) : this.before(from) - this.before(to)
  }

  /** The `n`-th main line (0 based) counted from `start`, which is itself a main line. */
  mainLineFrom(start: number, n: number): number {
    let line = start
    for (let left = n; left > 0; left--) {
      do line++
      while (this.has(line))
    }
    return line
  }
}

export class FineLines {
  readonly columns: AxisLines
  readonly rows: AxisLines

  constructor(columns = new AxisLines(), rows = new AxisLines()) {
    this.columns = columns
    this.rows = rows
  }

  /** Whether the cell lies on a fine line, so a path may only cross it. */
  isOnFineLine(c: GridCoord): boolean {
    return this.columns.has(c.x) || this.rows.has(c.y)
  }

  /** Manhattan distance between two cells in main lines. */
  distance(a: GridCoord, b: GridCoord): number {
    return this.columns.steps(a.x, b.x) + this.rows.steps(a.y, b.y)
  }

  /** Whether a dock on the cell needs no new room: its fine line has room already (see grid-dock-sizes.ts). */
  hasRoomAt(c: GridCoord): boolean {
    return this.columns.hasRoom(c.x) && this.rows.hasRoom(c.y)
  }

  /** The lines as seen by a search between the cells: their fine lines are open. */
  withOpen(cells: GridCoord[]): FineLines {
    if (!cells.some(c => this.isOnFineLine(c))) return this
    return new FineLines(this.columns.opened(cells.map(c => c.x)), this.rows.opened(cells.map(c => c.y)))
  }

  /** Mark the fine lines the path docks or turns on as used. */
  useLinesOf(path: GridCoord[]): void {
    for (const point of path) {
      this.columns.use(point.x)
      this.rows.use(point.y)
    }
  }
}
