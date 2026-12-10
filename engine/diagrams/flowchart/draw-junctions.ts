// ============================================================================
// ASCII renderer — bundle junctions
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/arrow.go.
// The character where bundled edges merge or split, chosen from the
// directions that actually connect to it.
// ============================================================================

import type { Direction, GridCoord, AsciiGraph, EdgeBundle } from './graph-types.js'
import { Up, Down, Left, Right, dirEquals } from './graph-types.js'
import { CellLayer } from '../../core/cell-layer.js'
import { determineDirection } from './edge-routing.js'
import { gridToDrawingCoord } from './grid-coords.js'

/** Which of the four sides of the junction have a line connected. */
interface Sides {
  up: boolean
  down: boolean
  left: boolean
  right: boolean
}

/** Mark the side a line leaves the junction towards. */
function markLeavingSide(sides: Sides, dir: Direction): void {
  if (dirEquals(dir, Down)) sides.down = true
  else if (dirEquals(dir, Up)) sides.up = true
  else if (dirEquals(dir, Right)) sides.right = true
  else if (dirEquals(dir, Left)) sides.left = true
}

/**
 * Mark the side a line arrives at the junction from. For example, a line
 * arriving going Right comes from the left; one going Down comes from above.
 */
function markArrivalSide(sides: Sides, dir: Direction): void {
  if (dirEquals(dir, Down)) sides.up = true
  else if (dirEquals(dir, Up)) sides.down = true
  else if (dirEquals(dir, Right)) sides.left = true
  else if (dirEquals(dir, Left)) sides.right = true
}

/** The first and last points of a path, ordered as (junction, next point away from it). */
function junctionEnds(path: GridCoord[], junctionAtStart: boolean): [GridCoord, GridCoord] {
  return junctionAtStart
    ? [path[0]!, path[1]!]
    : [path[path.length - 1]!, path[path.length - 2]!]
}

/** Analyze what directions actually connect to the junction. */
function connectedSides(bundle: EdgeBundle): Sides {
  const sides: Sides = { up: false, down: false, left: false, right: false }
  const isFanIn = bundle.type === 'fan-in'

  // Shared path: where the line continues to/from the shared node.
  // For fan-in it goes FROM junction TO target (index 0 is junction),
  // for fan-out FROM source TO junction (last index is junction).
  // This is the direction the shared path GOES from the junction.
  if (bundle.sharedPath.length >= 2) {
    const [junction, adjacent] = junctionEnds(bundle.sharedPath, isFanIn)
    markLeavingSide(sides, determineDirection(junction, adjacent))
  }

  // Each edge's path at the junction.
  // For fan-in pathToJunction goes FROM source TO junction (last is junction),
  // for fan-out FROM junction TO target (first is junction).
  for (const edge of bundle.edges) {
    if (edge.pathToJunction && edge.pathToJunction.length >= 2) {
      const [junction, adjacent] = junctionEnds(edge.pathToJunction, !isFanIn)
      markArrivalSide(sides, determineDirection(adjacent, junction))
    }
  }
  return sides
}

/** Junction character for the connected sides. ASCII mode always uses '+'. */
function junctionChar(sides: Sides, useAscii: boolean): string {
  if (useAscii) return '+'
  const { up, down, left, right } = sides
  if (up && down && left && right) return '┼'  // cross - all 4 directions
  if (down && left && right) return '┬'        // T pointing down
  if (up && left && right) return '┴'          // T pointing up
  if (up && down && right) return '├'          // T pointing right
  if (up && down && left) return '┤'           // T pointing left
  if (left && right) return '─'                // horizontal only
  if (up && down) return '│'                   // vertical only
  if (down && right) return '┌'                // corner
  if (down && left) return '┐'
  if (up && right) return '└'
  if (up && left) return '┘'
  return '┼'                                   // fallback
}

/**
 * Draw the junction character where bundled edges merge/split.
 *
 * Analyzes actual connecting directions to choose the correct character:
 * - ┼ (cross): lines from all 4 directions
 * - ┬ (T down): lines from left, right, and down
 * - ┴ (T up): lines from left, right, and up
 * - ├ (T right): lines from up, down, and right
 * - ┤ (T left): lines from up, down, and left
 */
export function drawJunctionCharacter(graph: AsciiGraph, bundle: EdgeBundle): CellLayer {
  const layer = CellLayer.over(graph.canvas)
  if (!bundle.junctionPoint) return layer

  const dc = gridToDrawingCoord(graph, bundle.junctionPoint)
  layer.set(dc.x, dc.y, junctionChar(connectedSides(bundle), graph.config.useAscii))
  return layer
}
