// ============================================================================
// ASCII renderer — docking cells of a node
//
// An edge docks on a cell of the grid right at one side of a node's block.
// A side offers a dock for every line between its corners: the middle one on
// the middle line of the block and one on each fine line beside it (see
// fine-lines.ts). A used fine line gets room, so the docks of a side stand a
// blank apart and the box grows with them (see grid-dock-sizes.ts). The block
// has the fine lines the busiest node needs (see dock-demand.ts). Self edges
// use the fine lines of a side in pairs (see loopDocks). On the top and bottom
// side of a slanted shape the docks stand only where the real edge of the box is
// (see lanesFitSide); the middle one always does.
// Everything that needs the cell of a side goes through here, so the layout
// of the block (see grid-block.ts) stays in one place.
// ============================================================================

import type { FineLines } from './fine-lines.js'
import { DOCK_LANE } from './grid-dock-sizes.js'
import { isBarState, isCompactState } from './compact-state.js'
import type { AsciiGraph, AsciiNode, Direction, GridCoord } from './graph-types.js'
import { Up, Down, Left, Right, Middle, dirEquals, gridCoordEquals } from './graph-types.js'
import { boxShape, naturalOutline } from './shapes/index.js'
import { hasPartialEdges, isDockRow, isInsideEdge } from './shapes/outline.js'
import { firstLaneOffset, lastLaneInset } from './shapes/dock-geometry.js'

/** Where along a side an edge docks: before the middle, in the middle, or after it. */
export type DockSlot = 'before' | 'middle' | 'after'

/** The four sides of a node. */
export const SIDES: readonly Direction[] = [Up, Down, Left, Right]

/** The middle line of a side must be this long for docks beside the middle to stand apart from it. */
const MIN_SIDE_FOR_SLOTS = 2

/**
 * How much longer than its natural length a side of a box may grow to make
 * room for its docks. A box with more edge ends than that has room for sends
 * the rest to its other sides (see edge-routing.ts) instead of growing on.
 * Small boxes offer MIN_SIDE_DOCKS docks anyway.
 */
export const MAX_SIDE_GROWTH = 2

/**
 * The docks every side offers, however small the box: a small box grows past
 * MAX_SIDE_GROWTH times its natural length for them (5 docks need 13 characters).
 */
const MIN_SIDE_DOCKS = 5

/**
 * The longest a side of `natural` characters may grow for what stands on it:
 * MAX_SIDE_GROWTH times its natural length, for a small box what MIN_SIDE_DOCKS docks need.
 * The docks stand two apart, a blank between them and between the outer ones
 * and the corners (see grid-dock-sizes.ts): a side with k docks is 2k + 3
 * characters long.
 */
export function maxSideLength(natural: number): number {
  return Math.max(MAX_SIDE_GROWTH * natural, 2 * MIN_SIDE_DOCKS + 3)
}

/**
 * The widest a box may grow for the labels on its lines (see maxSideLength),
 * or as wide as the lanes of the docks its routed edges use make it, if that
 * is wider. A pseudo-state is drawn to its content and has no limit.
 */
export function maxBoxWidths(graph: AsciiGraph): Map<AsciiNode, number> {
  const lanes = new Set(graph.fineLines.columns.usedLines().flatMap(({ line, partner }) => [line, partner]))
  return new Map(graph.nodes.map(node => {
    if (isPseudoState(node)) return [node, Infinity]
    const natural = boxShape(graph, node).gridColumns.reduce((sum, width) => sum + width, 0)
    return [node, Math.max(maxSideLength(natural), natural + DOCK_LANE * usedIn(lanes, node.gridCoord!.x + 1, graph.block.last - 1))]
  }))
}

/** How many of `count` lines from `first` on are in `lines`: the width of the used fine columns of a block is DOCK_LANE each (see grid-dock-sizes.ts). */
function usedIn(lines: Set<number>, first: number, count: number): number {
  let used = 0
  for (let line = first; line < first + count; line++) if (lines.has(line)) used++
  return used
}

/** How many docks fit on a side of `natural` characters without growing it past maxSideLength. */
function dockCapacity(natural: number): number {
  const fitting = Math.floor((maxSideLength(natural) - 3) / 2)
  // The docks come in pairs around the middle one
  return fitting - (fitting % 2 === 0 ? 1 : 0)
}

/** Shift of a slot along its side, in grid cells. */
const SLOT_SHIFT: Record<DockSlot, number> = { before: -1, middle: 0, after: 1 }

/** Up and Down lie in the middle column and run along x; Left and Right run along y. */
function runsAlongX(side: Direction): boolean {
  return side.x === Middle.x
}

/** The grid cell on the border of the node's block where an edge docks on `side`. */
export function dockCell(graph: AsciiGraph, node: AsciiNode, side: Direction, slot: DockSlot = 'middle'): GridCoord {
  return dockAtOffset(graph, node, side, graph.block.middle + SLOT_SHIFT[slot])
}

/** The cell of the side `offset` lines from the start of its border; the lines of the border itself are the corners. */
function dockAtOffset(graph: AsciiGraph, node: AsciiNode, side: Direction, offset: number): GridCoord {
  const alongX = runsAlongX(side)
  const { middle } = graph.block
  return {
    x: node.gridCoord!.x + (alongX ? offset : side.x * middle),
    y: node.gridCoord!.y + (alongX ? side.y * middle : offset),
  }
}

/** The side of the node a dock cell lies on, or undefined if it is no dock of the node. */
export function sideOfCell(graph: AsciiGraph, node: AsciiNode, cell: GridCoord): Direction | undefined {
  return SIDES.find(side => dockOffsets(graph).some(offset => gridCoordEquals(dockAtOffset(graph, node, side, offset), cell)))
}

/** The offsets along a side where a dock can lie: every line between the two corners. */
function dockOffsets(graph: AsciiGraph): number[] {
  return Array.from({ length: graph.block.last - 1 }, (_, i) => i + 1)
}

/** Whether the cell is the middle dock of a side of the node. */
export function isMiddleDock(graph: AsciiGraph, node: AsciiNode, cell: GridCoord): boolean {
  const side = sideOfCell(graph, node, cell)
  if (!side) return false
  const middle = dockCell(graph, node, side)
  return gridCoordEquals(middle, cell)
}

/** The small boxes (start, end, choice) and the bars (fork, join) of a state diagram are too small for more than one dock per side: edges share the middle one. */
function isPseudoState(node: AsciiNode): boolean {
  return isCompactState(node) || isBarState(node)
}

/** Length of the middle line of the side, in characters: the inner width or height of the box. */
function innerLength(graph: AsciiGraph, node: AsciiNode, side: Direction): number {
  // The node's own shape is enough: the box is never drawn narrower than its shape, and every
  // shape but the pseudo-states has at least MIN_SIDE_FOR_SLOTS inside (boxBorderPadding is
  // fixed at 1, see render.ts DEFAULT_LAYOUT).
  const { gridColumns, gridRows } = boxShape(graph, node)
  return (runsAlongX(side) ? gridColumns : gridRows)[1] ?? 0
}

/**
 * Whether the docks beside the middle of a side stand where the real edge of
 * the box is (see shapes/outline.ts): on the top and bottom side inside the top
 * or bottom edge (a slanted shape has corners further in than the box has), on
 * the left and right side on a row that is no edge line (the lid of a cylinder).
 * The outermost docks of the side are enough to check: an edge is one
 * stretch of cells, so every dock between the outermost two stands on it too.
 * Where they stand comes from the same calculation that sizes the shape
 * (see shapes/dock-geometry.ts), so this is judged before the grid has sizes.
 */
function lanesFitSide(graph: AsciiGraph, node: AsciiNode, side: Direction): boolean {
  // Only a slanted shape or one with a lid has an edge shorter than its box
  if (!hasPartialEdges(node.shape)) return true
  const outline = naturalOutline(graph, node)
  const { gridColumns, gridRows } = boxShape(graph, node)
  const [length, outer] = runsAlongX(side) ? [outline.width, gridColumns[0]] : [outline.height, gridRows[0]]
  const outermost = [firstLaneOffset(outer), length - 1 - lastLaneInset(outer)]
  if (!runsAlongX(side)) return outermost.every(y => isDockRow(outline, y))
  const edge = side.y === Up.y ? 'top' : 'bottom'
  return outermost.every(x => isInsideEdge(outline, edge, x))
}

/** The offsets of the dock lines, the middle one first, then the pairs ever further out: before, after, ... */
function offsetsMiddleFirst(graph: AsciiGraph): number[] {
  const { middle } = graph.block
  const pairs = Array.from({ length: middle - 1 }, (_, i) => [middle - 1 - i, middle + 1 + i]).flat()
  return [middle, ...pairs]
}

/**
 * The docks a side offers, the middle one first, then the ones beside it in
 * pairs, nearest first, as many as fit in MAX_SIDE_GROWTH times the natural
 * length of the side. A pseudo-state and a side with a single inner line
 * offer the middle alone (which sides a bar takes edges on is up to edge-ends.ts). A planned fan-out may need `wanted` docks (see
 * fan-out-plan.ts): then the side grows past that limit for it, as far as the block has docks.
 */
export function sideDocks(graph: AsciiGraph, node: AsciiNode, side: Direction, wanted = 0): GridCoord[] {
  const roomy = !isPseudoState(node) && innerLength(graph, node, side) >= MIN_SIDE_FOR_SLOTS && lanesFitSide(graph, node, side)
  const capacity = Math.max(wanted, dockCapacity(innerLength(graph, node, side) + 2))
  const offsets = roomy ? offsetsMiddleFirst(graph).slice(0, capacity) : [graph.block.middle]
  return offsets.map(offset => dockAtOffset(graph, node, side, offset))
}

/**
 * The docks along a side that self edges use, from one corner to the other,
 * the middle one included: the loops dock in pairs, one after the other
 * (see self-loops.ts). Empty for a pseudo-state, which is too small for them.
 */
export function loopDocks(graph: AsciiGraph, node: AsciiNode, side: Direction): GridCoord[] {
  if (isPseudoState(node)) return []
  const fitting = lanesFitSide(graph, node, side)
  return dockOffsets(graph)
    .filter(offset => fitting || offset === graph.block.middle)
    .map(offset => dockAtOffset(graph, node, side, offset))
}

/** Every dock the block has along a side, from one corner to the other, whatever the shape of the node. */
export function blockDocks(graph: AsciiGraph, node: AsciiNode, side: Direction): GridCoord[] {
  return dockOffsets(graph).map(offset => dockAtOffset(graph, node, side, offset))
}

/**
 * How far a box may grow for the lanes of new docks in the second search for
 * crossings (see crossing-retry.ts): at most RETRY_GROWTH_FACTOR times its natural
 * length, for a small box RETRY_GROWTH_FLOOR characters. Stricter than maxSideLength,
 * so a box does not swell for the sake of one crossing.
 */
const RETRY_GROWTH_FACTOR = 1.5
const RETRY_GROWTH_FLOOR = 9

/** The fine lines of an axis that count as lanes: the used ones, plus those of `cells` that have no room left. */
function lanesWith(lines: FineLines['columns'], axis: 'x' | 'y', cells: GridCoord[]): Set<number> {
  const lanes = new Set(lines.usedLines().flatMap(({ line, partner }) => [line, partner]))
  for (const line of lanesOfCells(lines, axis, cells)) lanes.add(line)
  return lanes
}

/** The lines (with their partners) of the `cells` on an axis that have no room left. */
function lanesOfCells(lines: FineLines['columns'], axis: 'x' | 'y', cells: GridCoord[]): number[] {
  return cells.flatMap(cell => {
    const line = cell[axis]
    return lines.has(line) && !lines.hasRoom(line) ? [line, lines.partnerOf(line)!] : []
  })
}

/** Whether a box stays within the retry limit in one dimension; `grown` is how many used lanes it holds after the new docks. */
function dimensionWithinLimit(natural: number, grown: number): boolean {
  return natural + DOCK_LANE * grown <= Math.max(RETRY_GROWTH_FACTOR * natural, RETRY_GROWTH_FLOOR)
}

/**
 * A test for the lanes of new docks in the second search (see crossing-retry.ts). It
 * takes the lanes the box widths and heights stand on once, with the docks of
 * `routeEnds` (the route being replaced, whose room is asked for anyway), and then
 * tells for any new docks whether every box whose block they enter stays within
 * the retry limit in width and height. A box that was over its limit already fails
 * only if the new docks widen it further. A pseudo-state is drawn to its content
 * and has no limit.
 */
export function growthLimiter(graph: AsciiGraph, routeEnds: GridCoord[]): (newDocks: GridCoord[]) => boolean {
  const { columns, rows } = graph.fineLines
  const before = { x: lanesWith(columns, 'x', routeEnds), y: lanesWith(rows, 'y', routeEnds) }
  const last = graph.block.last
  // The natural size of a box is worked out when a dock first widens it, and once
  const naturals = new Map<AsciiNode, { x: number; y: number }>()
  const naturalSize = (node: AsciiNode, axis: 'x' | 'y'): number => {
    if (!naturals.has(node)) {
      const { gridColumns, gridRows } = boxShape(graph, node)
      const total = (sizes: number[]) => sizes.reduce((sum, size) => sum + size, 0)
      naturals.set(node, { x: total(gridColumns), y: total(gridRows) })
    }
    return naturals.get(node)![axis]
  }
  const widened = (axis: 'x' | 'y', lanes: number[], node: AsciiNode, after: Set<number>): boolean => {
    const start = node.gridCoord![axis] + 1
    if (!lanes.some(line => line >= start && line < start + last - 1)) return true
    return dimensionWithinLimit(naturalSize(node, axis), usedIn(after, start, last - 1))
  }
  return newDocks => {
    const added = {
      x: lanesOfCells(columns, 'x', newDocks).filter(line => !before.x.has(line)),
      y: lanesOfCells(rows, 'y', newDocks).filter(line => !before.y.has(line)),
    }
    if (added.x.length === 0 && added.y.length === 0) return true
    const after = { x: new Set([...before.x, ...added.x]), y: new Set([...before.y, ...added.y]) }
    return graph.nodes.every(node => isPseudoState(node)
      || (widened('x', added.x, node, after.x) && widened('y', added.y, node, after.y)))
  }
}
