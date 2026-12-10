// ============================================================================
// ASCII renderer — which grid cells the routed edges already use
//
// Edges of different owners must not dock onto each other's lines or run
// along them. Every routed edge leaves its cells here; the pathfinder prices
// the cells of foreign edges high, so a later edge walks around them. A right
// angle crossing stays free, except on a dock: an arrow or a start never
// sits on a foreign line.
//
// The owner of an edge is its source, or for the edges of a fan-in bundle the
// bundle (its target): the legs and the trunk of a fan-in belong to the
// bundle alone, so no other edge of a source may branch off them. An edge
// that shares its dock with no other edge of its source (see
// dock-assignment.ts) is an owner of its own: an edge with a start mark, a
// second edge between the same two nodes, or an edge of a planned fan-out
// (see fan-out-plan.ts). It runs beside the others instead of branching off
// their lines. Edges of a source that are not bundled share their cells only
// with the edges that leave on the same dock (see routeOwner): since each
// edge may have a dock of its own, two lines from different docks would
// otherwise cross or run into each other for free.
// ============================================================================

import type { AsciiEdge, GridCoord } from './graph-types.js'
import { gridCoordEquals, gridCellNumber, gridKey } from './graph-types.js'
import { endKey } from './edge-ends.js'
import type { StepCost } from './pathfinder.js'
import type { FineLines } from './fine-lines.js'

/**
 * Price of one step into, or one turn inside, a cell of a foreign edge. A
 * detour of up to this many cells is cheaper; a longer one runs along.
 */
const FOREIGN_CELL_COST = 25

/**
 * Price of crossing a line of the route's own owner at a right angle, as
 * much as one step: the edges of one dock branch off their shared trunk
 * instead of crossing it, which is no longer.
 */
const OWN_CROSSING_COST = 1

/** The owner of an edge: its source, or its fan-in bundle. Edges of one owner may share cells. */
export function edgeOwner(edge: AsciiEdge): string {
  if (edge.bundle?.type === 'fan-in') return `fan-in:${endKey(edge, false)}`
  if (edge.fanOut) return `fan-out:${endKey(edge, true)}#${edge.fanOut.track}`
  const alone = edge.parallel || edge.startEnd !== 'none'
  return alone ? `edge:${endKey(edge, true)}>${endKey(edge, false)}#${edge.parallel ?? 0}` : `from:${endKey(edge, true)}`
}

/**
 * The owner of the edge on a route that leaves on `start` (see top of file):
 * the owner of an unbundled edge of a source is the source and that dock. A
 * route whose start is not known yet (undefined) shares cells with no such edge.
 */
export function routeOwner(edge: AsciiEdge, start: GridCoord | undefined): string {
  const owner = edgeOwner(edge)
  if (!owner.startsWith('from:') || edge.bundle) return owner
  return start ? `${owner}@${gridKey(start)}` : `${owner}@`
}

/** What the edges do in one cell. A corner or a dock does both. */
interface CellUse {
  owners: Set<string>
  horizontal: boolean
  vertical: boolean
}

const sign = (n: number) => Math.sign(n)

/** The cells of a path with the way the path runs through each, corners and ends included. */
export function usesOfPath(path: GridCoord[]): { cell: GridCoord; horizontal: boolean; vertical: boolean }[] {
  const uses: { cell: GridCoord; horizontal: boolean; vertical: boolean }[] = []
  path.forEach((point, i) => {
    // A waypoint is a corner, a junction or a dock: it blocks both ways
    uses.push({ cell: point, horizontal: true, vertical: true })
    const next = path[i + 1]
    if (!next) return
    const straight = point.x === next.x || point.y === next.y
    if (!straight) return
    const dx = sign(next.x - point.x)
    const dy = sign(next.y - point.y)
    for (let c = { x: point.x + dx, y: point.y + dy }; c.x !== next.x || c.y !== next.y; c = { x: c.x + dx, y: c.y + dy }) {
      uses.push({ cell: c, horizontal: dy === 0, vertical: dx === 0 })
    }
  })
  return uses
}

export class EdgeOccupancy {
  private readonly cells = new Map<number, CellUse>()

  /**
   * Fine lines nobody uses are only crossed (see fine-lines.ts), so their
   * cells count for nothing in a penalty. They are recorded all the same: a
   * fine line may come into use later.
   */
  private readonly fine: FineLines

  constructor(fine: FineLines) {
    this.fine = fine
  }

  /** The cells of a path on main lines of `fine`, in order. */
  private mainCells(path: GridCoord[], fine: FineLines): { cell: GridCoord; horizontal: boolean; vertical: boolean }[] {
    return usesOfPath(path).filter(use => !fine.isOnFineLine(use.cell))
  }

  /** An independent copy: recording on it leaves this one as it is. */
  copy(): EdgeOccupancy {
    const copy = new EdgeOccupancy(this.fine)
    for (const [key, use] of this.cells) copy.cells.set(key, { ...use, owners: new Set(use.owners) })
    return copy
  }

  /** Remember the cells of a routed path for its owner. */
  record(owner: string, path: GridCoord[]): void {
    for (const { cell, horizontal, vertical } of usesOfPath(path)) {
      const use = this.cells.get(gridCellNumber(cell)) ?? { owners: new Set<string>(), horizontal: false, vertical: false }
      use.owners.add(owner)
      use.horizontal ||= horizontal
      use.vertical ||= vertical
      this.cells.set(gridCellNumber(cell), use)
    }
  }

  /** Whether an owner other than the given ones has a line in the use. */
  private isForeignUse(owners: readonly string[], use: CellUse): boolean {
    for (const o of use.owners) if (!owners.includes(o)) return true
    return false
  }

  /** The cell's use if an owner other than the given ones has a line there, else undefined. */
  private foreignUse(owners: readonly string[], cell: GridCoord): CellUse | undefined {
    const use = this.cells.get(gridCellNumber(cell))
    return use && this.isForeignUse(owners, use) ? use : undefined
  }

  /** Whether another owner has a line in the cell. */
  isForeign(owner: string, cell: GridCoord): boolean {
    return this.foreignUse([owner], cell) !== undefined
  }

  /** Whether a step into the cell crosses its line at a right angle. */
  private crosses(use: CellUse, current: GridCoord, next: GridCoord): boolean {
    const horizontalStep = next.y === current.y
    return horizontalStep ? use.vertical && !use.horizontal : use.horizontal && !use.vertical
  }

  /**
   * Extra cost for the pathfinder: entering a foreign cell (a crossing is
   * free, or costs `crossingPrice`, but not on one of the `docks`), turning
   * inside one, or crossing a line of the route's own owner. `owners`:
   * the owners the route may have, one per dock it may leave on (see routeOwner).
   */
  stepCost(owners: readonly string[], docks: GridCoord[] = [], crossingPrice = 0): StepCost {
    return (current, next, previous) => {
      let cost = 0
      const use = this.cells.get(gridCellNumber(next))
      if (use) {
        if (this.isForeignUse(owners, use)) {
          if (docks.some(dock => gridCoordEquals(dock, next)) || !this.crosses(use, current, next)) cost += FOREIGN_CELL_COST
          else cost += crossingPrice
        } else if (this.crosses(use, current, next)) cost += OWN_CROSSING_COST
      }
      const turns = previous && (sign(next.x - current.x) !== sign(current.x - previous.x) || sign(next.y - current.y) !== sign(current.y - previous.y))
      return turns && this.foreignUse(owners, current) ? cost + FOREIGN_CELL_COST : cost
    }
  }

  /** How many lines of other owners the path crosses at a right angle. */
  crossings(owner: string, path: GridCoord[]): number {
    return usesOfPath(path).filter(({ cell, horizontal, vertical }) => {
      const use = horizontal !== vertical && this.foreignUse([owner], cell)
      return use && (horizontal ? use.vertical && !use.horizontal : use.horizontal && !use.vertical)
    }).length
  }

  /**
   * Total foreign cost of a finished path, crossings of its own owner's
   * lines included (see stepCost). Its two ends are docks. `fine`
   * tells the lines the path may run on, if it opened some (see fine-lines.ts).
   */
  penalty(owner: string, path: GridCoord[], fine: FineLines = this.fine): number {
    const cells = this.mainCells(path, fine).map(use => use.cell)
    if (cells.length === 0) return 0
    const cost = this.stepCost([owner], [cells[cells.length - 1]!])
    let total = this.isForeign(owner, cells[0]!) ? FOREIGN_CELL_COST : 0
    for (let i = 1; i < cells.length; i++) {
      total += cost(cells[i - 1]!, cells[i]!, i > 1 ? cells[i - 2]! : null)
    }
    return total
  }
}
