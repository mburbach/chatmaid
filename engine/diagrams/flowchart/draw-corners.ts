// ============================================================================
// ASCII renderer — path corners
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/arrow.go.
// Corner characters where an edge path changes direction. Used by plain and
// bundled edges alike.
// ============================================================================

import type { Direction, GridCoord, AsciiGraph } from './graph-types.js'
import { Up, Down, Left, Right, dirEquals } from './graph-types.js'
import { CellLayer } from '../../core/cell-layer.js'
import { determineDirection } from './edge-routing.js'
import { gridToDrawingCoord } from './grid-coords.js'

/** A bend, named by the direction we arrive in and the direction we leave in. */
type Bend = readonly [arrive: Direction, leave: Direction]

/** Which bends make which Unicode corner character. */
const CORNER_BENDS: ReadonlyArray<readonly [char: string, bends: readonly Bend[]]> = [
  ['┐', [[Right, Down], [Up, Left]]],
  ['┘', [[Right, Up], [Down, Left]]],
  ['┌', [[Left, Down], [Up, Right]]],
  ['└', [[Left, Up], [Down, Right]]],
]

/** Corner character for a bend. ASCII mode and unknown bends use '+'. */
function cornerChar(prevDir: Direction, nextDir: Direction, useAscii: boolean): string {
  if (useAscii) return '+'
  for (const [char, bends] of CORNER_BENDS) {
    if (bends.some(([arrive, leave]) => dirEquals(prevDir, arrive) && dirEquals(nextDir, leave))) {
      return char
    }
  }
  return '+'
}

/**
 * Draw corner characters onto `layer` at the path bends (where the
 * direction changes). Uses ┌┐└┘ in Unicode mode, + in ASCII mode.
 */
export function drawCornersOnto(layer: CellLayer, graph: AsciiGraph, path: GridCoord[]): void {
  for (let idx = 1; idx < path.length - 1; idx++) {
    const coord = path[idx]!
    const dc = gridToDrawingCoord(graph, coord)
    const prevDir = determineDirection(path[idx - 1]!, coord)
    const nextDir = determineDirection(coord, path[idx + 1]!)
    layer.set(dc.x, dc.y, cornerChar(prevDir, nextDir, graph.config.useAscii))
  }
}

/** Draw the corners of a path on a fresh layer. */
export function drawCorners(graph: AsciiGraph, path: GridCoord[]): CellLayer {
  const layer = CellLayer.over(graph.canvas)
  drawCornersOnto(layer, graph, path)
  return layer
}
