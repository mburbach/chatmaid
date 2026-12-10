// ============================================================================
// Class diagram line back that runs right of the boxes
//
// Of more than two labeled lines back into one box from one level, the
// rightmost source mirrors the leftmost one (side-return.ts): it leaves its box
// at the right wall, runs up in a column right of everything on the levels it
// passes and docks at the right wall of its target, in the name row. Its label
// stands right of the vertical piece. The other lines keep their way on the left.
// A source with a box or a loop right of it leaves at its bottom instead, like
// the lines on the left (side-return-below.ts), and runs right under the boxes
// beside it. A target with a box right of it keeps a column free between them
// for the piece: the boxes right of the target on its level move right. A target with a loop
// keeps the old way.
// ============================================================================

import type { DrawContext } from './draw-context.js'
import { moveBoxesRight, paddedLabelWidth, rightEnd, type PlacedClass } from './layout.js'
import { replanBentLines, type Ports } from './ports.js'
import { getTipShape } from './markers.js'
import { putMarker, type DrawnRoute, type Route, type RouteShape } from './route.js'
import { drawExitBelow, holds, reserveRowsBelow } from './side-return-below.js'
import type { LaneReserve } from './lanes.js'
import { drawLabelInFreeRows } from './two-way-skip.js'
import type { ClassDiagram, ClassRelationship } from './types.js'

/** Lines back from more than this many sources send the rightmost one right. */
const MIN_SOURCES_FOR_RIGHT = 3

/** The boxes right of the target on its level: they move right to free a column beside the target for the piece. */
const boxesBesideTarget = (rel: ClassRelationship, levelOf: Map<string, number>, placed: Map<string, PlacedClass>) => {
  const target = placed.get(rel.to)!
  return [...placed.values()].filter(box => levelOf.get(box.cls.id) === levelOf.get(target.cls.id) && box.x > target.x)
}

/** Does every line of the box come from a level above? Then moving the box alone only slides the ends of those lines. */
const hangsFromAbove = (box: PlacedClass, diagram: ClassDiagram, levelOf: Map<string, number>) =>
  diagram.relationships.every(rel => (rel.from !== box.cls.id && rel.to !== box.cls.id) || (rel.to === box.cls.id && levelOf.get(rel.from)! < levelOf.get(box.cls.id)!))

/** The line of the rightmost source of a group of lines on one level, if the group is big enough and its target has a free wall. */
function rightmostOf(group: ClassRelationship[], diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>): ClassRelationship | undefined {
  const sources = new Set(group.map(rel => rel.from))
  if (sources.size < MIN_SOURCES_FOR_RIGHT || new Set([...sources].map(id => levelOf.get(id))).size !== 1) return undefined
  const rightmost = group.reduce((best, rel) => (placed.get(rel.from)!.x > placed.get(best.from)!.x ? rel : best))
  const movable = boxesBesideTarget(rightmost, levelOf, placed).every(box => hangsFromAbove(box, diagram, levelOf))
  return placed.get(rightmost.to)!.loops === undefined && movable ? rightmost : undefined
}

/** From `candidates` (labeled lines back over levels), per target the line that runs right of the boxes. */
export function findRightReturns(candidates: ClassRelationship[], diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>): Set<ClassRelationship> {
  const lines = [...new Set(candidates.map(rel => rel.to))].map(target => rightmostOf(candidates.filter(rel => rel.to === target), diagram, levelOf, placed))
  return new Set(lines.filter(rel => rel !== undefined))
}

/** First free column right of the boxes of the levels the line spans (but those beside the target, which move away) and of the ports and labels of the lines there. */
function pieceColumn(rel: ClassRelationship, diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports): number {
  const [top, bottom] = [levelOf.get(rel.to)!, levelOf.get(rel.from)!]
  const moving = new Set(boxesBesideTarget(rel, levelOf, placed).map(box => box.cls.id))
  const spanned = (id: string) => levelOf.get(id)! >= top && levelOf.get(id)! <= bottom
  const boxes = [...placed.values()].filter(box => spanned(box.cls.id) && !moving.has(box.cls.id)).map(rightEnd)
  const portLines = diagram.relationships.filter(other => other !== rel && !moving.has(other.from) && !moving.has(other.to) && (spanned(other.from) || spanned(other.to)))
  const portEnds = portLines.flatMap(other => [ports.fromX.get(other), ports.toX.get(other)].filter(x => x !== undefined).map(x => x + (other.label === undefined ? 1 : paddedLabelWidth(other.label))))
  return Math.max(...boxes, ...portEnds) + 1
}

/** Columns between the piece and the first box beside the target: the piece, a free column, the box. */
const PIECE_TO_NEIGHBOUR = 2

/** Move the boxes beside the target right, with the ends of their lines, to leave room between the piece and the first of them. */
function moveBesideTarget(rel: ClassRelationship, column: number, diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports): void {
  const beside = boxesBesideTarget(rel, levelOf, placed)
  const columns = Math.max(0, column + PIECE_TO_NEIGHBOUR - Math.min(Infinity, ...beside.map(box => box.x)))
  moveBoxesRight(beside, columns, diagram, ports)
}

/** The source has a box or a loop right of it: its wall is not free, so the line leaves at the bottom. */
const hasRightNeighbour = (box: PlacedClass, levelOf: Map<string, number>, placed: Map<string, PlacedClass>) =>
  box.loops !== undefined || [...placed.values()].some(other => other !== box && levelOf.get(other.cls.id) === levelOf.get(box.cls.id) && other.x > box.x)

/** The lines of one source go outwards from the nearest target (the lowest level): each piece lies right of the label of the one inside. */
const nearestTargetFirst = (rels: Set<ClassRelationship>, levelOf: Map<string, number>) => [...rels].sort((a, b) => levelOf.get(b.to)! - levelOf.get(a.to)!)

/** First column right of the piece of the line of the same source inside `rel` and of its label (0 if there is none). */
function clearOfInnerPiece(rel: ClassRelationship, ports: Ports): number {
  const inner = [...ports.sideRight].filter(([other]) => other.from === rel.from)
  return Math.max(0, ...inner.map(([other, column]) => column + paddedLabelWidth(other.label!) + 1))
}

/** Plan the columns of the pieces of the lines that run right: make room beside the target if a box stands there, and keep rows below the source level for a line that leaves at the bottom. */
export function planRightReturns(rels: Set<ClassRelationship>, diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports, reserves: Map<number, LaneReserve>): void {
  for (const rel of nearestTargetFirst(rels, levelOf)) {
    const column = Math.max(pieceColumn(rel, diagram, levelOf, placed, ports), clearOfInnerPiece(rel, ports))
    moveBesideTarget(rel, column, diagram, levelOf, placed, ports)
    replanBentLines(diagram, levelOf, ports)
    ports.sideRight.set(rel, column)
    if (!hasRightNeighbour(placed.get(rel.from)!, levelOf, placed)) continue
    reserveRowsBelow([rel], levelOf, reserves, ports.sideBelow)
    ports.sideBelow.add(rel)
  }
}

/** Row where the line leaves its source: the middle of its right wall, or the run under its level if it leaves at the bottom. */
const exitRowRight = (r: Route) => r.belowRow ?? r.fromP.y + Math.floor(r.fromP.height / 2)

/** Row where the line enters its target: the name row. */
const dockRowRight = (r: Route) => r.toP.y + 1

/** Anchor of the source's end (cardinality): beside the exit, above its row. */
export const rightExitAnchor = (r: Route) => ({ x: r.fromP.x + r.fromP.width + 2, y: exitRowRight(r) - 1 })

/** Anchor of the target's end (cardinality): beside the dock, below its row. */
export const rightDockAnchor = (r: Route) => ({ x: r.sideRight!, y: dockRowRight(r) + 1 })

/** From the right wall of the source (or its bottom) sideways to the piece, which starts here. */
function drawExit(ctx: DrawContext, r: Route): void {
  const { canvas, useAscii } = ctx
  if (r.sideBelow) return drawExitBelow(ctx, r)
  const [x, y] = [r.sideRight!, exitRowRight(r)]
  // Lines of one source share the exit: where another run ends, the corner becomes a junction.
  for (let column = r.fromP.x + r.fromP.width; column <= x; column++) {
    if (!holds(ctx, column, y, '┘┴')) canvas.set(column, y, r.lineH, 'line')
    else canvas.set(column, y, '┴', 'junction')
  }
  if (useAscii) return
  const corner = holds(ctx, x, y, '╌─┴') ? '┴' : '┘'
  canvas.set(x, y, corner, corner === '┴' ? 'junction' : 'corner')
  canvas.set(r.fromP.x + r.fromP.width - 1, y, '├', 'junction')
}

/** From the piece left to the right wall of the target, ending in the marker. */
function drawDock(ctx: DrawContext, r: Route): void {
  const { canvas, useAscii } = ctx
  const [x, y] = [r.sideRight!, dockRowRight(r)]
  const wall = r.toP.x + r.toP.width - 1
  for (let column = wall + 1; column <= x; column++) canvas.set(column, y, r.lineH, 'line')
  if (!useAscii) canvas.set(x, y, '┐', 'corner')
  const markers = r.marker.ends.filter(end => end.at === 'to')
  // Without a marker at the target the line meets its wall like the exit at the source: as a junction.
  if (!useAscii && markers.length === 0) canvas.set(wall, y, '├', 'junction')
  for (const { type } of markers) putMarker(ctx, wall + 1, y, getTipShape(type, useAscii, 'left'))
}

/** Marker of the line at its source, right of the wall or below the box. */
function drawSourceMarker(ctx: DrawContext, r: Route): void {
  for (const { type, at } of r.marker.ends) {
    if (at !== 'from') continue
    if (r.sideBelow) putMarker(ctx, r.fromCX, r.fromBY + 1, getTipShape(type, ctx.useAscii, 'up'))
    else ctx.canvas.set(r.fromP.x + r.fromP.width, exitRowRight(r), getTipShape(type, ctx.useAscii, 'left'), 'arrow')
  }
}

/** The line leaves the source at its right wall, runs up its piece right of the boxes and docks at the right wall of its target. */
export function drawRightReturnRoute(ctx: DrawContext, r: Route): RouteShape {
  const x = r.sideRight!
  const [exitY, dockY] = [exitRowRight(r), dockRowRight(r)]
  ctx.canvas.grow(x + 2, ctx.layout.height)
  drawExit(ctx, r)
  drawDock(ctx, r)
  for (let y = exitY - 1; y > dockY; y--) if (!holds(ctx, x, y, '─╌')) ctx.canvas.set(x, y, r.lineV, 'line')
  drawSourceMarker(ctx, r)
  return { sourcePiece: { x, lo: exitY, hi: exitY - 1 }, targetPiece: { x, lo: dockY + 1, hi: exitY - 1 }, bendY: dockY, spanFrom: r.toP.x + r.toP.width, spanTo: x }
}

/** The label stands right of the piece, on the first row from its middle where it fits. */
export function drawRightReturnLabel(ctx: DrawContext, d: DrawnRoute): void {
  const piece = d.shape!.targetPiece
  d.labelY = drawLabelInFreeRows(ctx, d.route.rel.label!, piece.x + 1, piece.lo, piece.hi)
}
