// ============================================================================
// ASCII renderer — who sits on which dock
//
// The ledger records, for every routed edge, the dock where it leaves its
// source and the dock where it enters its target. It is kept in step with
// edge.path: every route is written through setPath, which releases the ends
// of the old route and claims those of the new one. An edge without a route
// holds no dock.
// ============================================================================

import type { AsciiEdge, GridCoord } from './graph-types.js'
import { endKey } from './edge-ends.js'

/** One end of an edge: where it leaves its source (leaving) or enters its target. */
export interface DockEnd {
  edge: AsciiEdge
  leaving: boolean
}

/** Key of a dock: the end (node or frame) and the cell on its edge. */
function dockKey(key: string, cell: GridCoord): string {
  return `${key}|${cell.x},${cell.y}`
}

/** The dock a route claims at its start (leaving) or at its arrival. */
export function dockOfPath(path: GridCoord[], leaving: boolean): GridCoord {
  return leaving ? path[0]! : path[path.length - 1]!
}

/** The ends a route claims: its first cell as the start, its last as the arrival. */
function endsOf(path: GridCoord[]): { leaving: boolean, cell: GridCoord }[] {
  if (path.length === 0) return []
  return [true, false].map(leaving => ({ leaving, cell: dockOfPath(path, leaving) }))
}

export class DockLedger {
  private readonly held = new Map<string, DockEnd[]>()

  /** Give the edge a new route (empty: none): its old ends are released, the new ones claimed. */
  setPath(edge: AsciiEdge, path: GridCoord[]): void {
    for (const { leaving, cell } of endsOf(edge.path)) this.release(edge, leaving, cell)
    edge.path = path
    for (const { leaving, cell } of endsOf(path)) this.claim(edge, leaving, cell)
  }

  /** The dock the edge holds at its start (leaving) or arrival. Only for a routed edge. */
  dockOf(edge: AsciiEdge, leaving: boolean): GridCoord {
    return dockOfPath(edge.path, leaving)
  }

  /** The routed edge ends of the end `key` that sit on the cell. */
  holders(key: string, cell: GridCoord): readonly DockEnd[] {
    return this.held.get(dockKey(key, cell)) ?? []
  }

  private claim(edge: AsciiEdge, leaving: boolean, cell: GridCoord): void {
    const key = dockKey(endKey(edge, leaving), cell)
    this.held.set(key, [...(this.held.get(key) ?? []), { edge, leaving }])
  }

  private release(edge: AsciiEdge, leaving: boolean, cell: GridCoord): void {
    const key = dockKey(endKey(edge, leaving), cell)
    const rest = (this.held.get(key) ?? []).filter(end => end.edge !== edge || end.leaving !== leaving)
    if (rest.length > 0) this.held.set(key, rest)
    else this.held.delete(key)
  }
}
