// ============================================================================
// ASCII renderer — arrowheads and box-start connectors
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/arrow.go.
// The characters at the two ends of an edge: the arrowhead at the target and
// the junction character where the edge leaves the source box.
// ============================================================================

import type { DrawingCoord } from '../../core/types.js'
import type { EdgeEnd } from './types.js'
import type { Direction, AsciiGraph } from './graph-types.js'
import { Up, Down, Left, Right, UpperLeft, UpperRight, LowerLeft, LowerRight, Middle, dirEquals } from './graph-types.js'
import { CellLayer } from '../../core/cell-layer.js'
import { determineDirection } from './edge-routing.js'

/** An edge end that is drawn as a character (not 'none'). */
export type DrawnEnd = Exclude<EdgeEnd, 'none'>

/** Characters for cross (--x) and circle (--o) ends, in Unicode and ASCII mode alike. */
const CROSS_CHAR = 'x'
const CIRCLE_CHAR = 'o'

type HeadEntry = readonly [dir: Direction, unicode: string, ascii: string]

/** Arrowheads for the four straight directions: triangles (▲▼◄►) or ^v<>. */
const STRAIGHT_HEADS: readonly HeadEntry[] = [
  [Up, '▲', '^'],
  [Down, '▼', 'v'],
  [Left, '◄', '<'],
  [Right, '►', '>'],
]

/** Arrowheads for the four diagonal directions (Unicode only). */
const DIAGONAL_HEADS: readonly HeadEntry[] = [
  [UpperRight, '◥', ''],
  [UpperLeft, '◤', ''],
  [LowerRight, '◢', ''],
  [LowerLeft, '◣', ''],
]

/** Arrowhead character for a direction, or undefined if there is none. */
function headChar(dir: Direction, useAscii: boolean, withDiagonals: boolean): string | undefined {
  const table = withDiagonals && !useAscii ? [...STRAIGHT_HEADS, ...DIAGONAL_HEADS] : STRAIGHT_HEADS
  const entry = table.find(([d]) => dirEquals(dir, d))
  return entry && (useAscii ? entry[2] : entry[1])
}

/** Character for a cross or circle end, or undefined for an arrow. */
function fixedEndChar(end: DrawnEnd): string | undefined {
  if (end === 'cross') return CROSS_CHAR
  if (end === 'circle') return CIRCLE_CHAR
  return undefined
}

/**
 * Draw the end mark at the end of an edge path: an arrowhead with triangular
 * Unicode symbols (▲▼◄►) or ASCII symbols (^v<>), a cross (x) or a circle (o).
 */
export function drawArrowHead(
  graph: AsciiGraph,
  lastLine: DrawingCoord[],
  fallbackDir: Direction,
  end: DrawnEnd,
): CellLayer {
  const layer = CellLayer.over(graph.canvas)
  if (lastLine.length === 0) return layer

  const from = lastLine[0]!
  const lastPos = lastLine[lastLine.length - 1]!
  let dir = determineDirection(from, lastPos)
  if (lastLine.length === 1 || dirEquals(dir, Middle)) dir = fallbackDir

  const useAscii = graph.config.useAscii
  const char = fixedEndChar(end)
    ?? headChar(dir, useAscii, true)
    ?? headChar(fallbackDir, useAscii, true)
    ?? (useAscii ? '*' : '●')

  layer.set(lastPos.x, lastPos.y, char)
  return layer
}

/**
 * Draw a lone end mark of a bundled edge at `pos`; an arrowhead points in `dir`.
 * Anything but the four straight directions points down.
 */
export function drawBundleHeadAt(graph: AsciiGraph, pos: DrawingCoord, dir: Direction, end: DrawnEnd): CellLayer {
  const layer = CellLayer.over(graph.canvas)
  layer.set(pos.x, pos.y, endMarkChar(dir, end, graph.config.useAscii))
  return layer
}

/** The character of an end mark of a bundled edge: an arrowhead points in `dir` (down for anything but the four straight directions). */
export function endMarkChar(dir: Direction, end: DrawnEnd, useAscii: boolean): string {
  return fixedEndChar(end) ?? headChar(dir, useAscii, false) ?? (useAscii ? 'v' : '▼')
}

/** Junction character where an edge leaves the source box, by leaving direction. */
export function boxStartChar(dir: Direction): string | undefined {
  if (dirEquals(dir, Up)) return '┴'
  if (dirEquals(dir, Down)) return '┬'
  if (dirEquals(dir, Left)) return '┤'
  if (dirEquals(dir, Right)) return '├'
  return undefined
}

/** Junction character where an edge without end mark arrives at the target box, by arriving direction. */
export function boxEndChar(arrivingDir: Direction): string | undefined {
  if (dirEquals(arrivingDir, Down)) return boxStartChar(Up)
  if (dirEquals(arrivingDir, Up)) return boxStartChar(Down)
  if (dirEquals(arrivingDir, Right)) return boxStartChar(Left)
  if (dirEquals(arrivingDir, Left)) return boxStartChar(Right)
  return undefined
}
