// ============================================================================
// ASCII renderer — the grid of occupied cells
//
// A map from grid key to node that also knows its own extent, so the search
// for a path need not read all keys before every search (see searchBounds).
// ============================================================================

import type { AsciiNode, GridCoord } from './graph-types.js'
import { gridCoordFromKey } from './graph-types.js'

/** The highest column and row of the keys of a grid. */
export function gridExtentOf(grid: ReadonlyMap<string, AsciiNode>): GridCoord {
  const extent: GridCoord = { x: 0, y: 0 }
  for (const key of grid.keys()) {
    const { x, y } = gridCoordFromKey(key)
    extent.x = Math.max(extent.x, x)
    extent.y = Math.max(extent.y, y)
  }
  return extent
}

/**
 * The grid of the graph. Every write goes through set, delete or clear, so the
 * extent is kept up to date: set raises it, clear resets it, and delete (which
 * may lower it) marks it stale to be read again on the next request.
 */
export class OccupiedGrid extends Map<string, AsciiNode> {
  private highest: GridCoord = { x: 0, y: 0 }
  private stale = false

  override set(key: string, node: AsciiNode): this {
    const { x, y } = gridCoordFromKey(key)
    this.highest.x = Math.max(this.highest.x, x)
    this.highest.y = Math.max(this.highest.y, y)
    return super.set(key, node)
  }

  override delete(key: string): boolean {
    this.stale = true
    return super.delete(key)
  }

  override clear(): void {
    this.highest = { x: 0, y: 0 }
    this.stale = false
    super.clear()
  }

  /** The highest column and row occupied, (0, 0) for an empty grid. */
  extent(): GridCoord {
    if (this.stale) {
      this.highest = gridExtentOf(this)
      this.stale = false
    }
    return this.highest
  }
}

/** The extent of any grid: the kept one for an OccupiedGrid, else read from its keys. */
export function gridExtent(grid: ReadonlyMap<string, AsciiNode>): GridCoord {
  return grid instanceof OccupiedGrid ? grid.extent() : gridExtentOf(grid)
}
