// ============================================================================
// Class diagram labeled lines back that leave their source sideways
//
// A labeled line from a lower level up over other boxes cannot run straight up
// from the centre of its source when one of those boxes stands in the way.
// Detouring beside the boxes leaves the label no room: the lines and labels of
// the boxes left of it fill the gap. So the line leaves its source at the left
// wall, runs up left of the boxes it passes and enters its target from below.
// Its label stands left of the vertical piece. The layout moves the boxes right
// of that piece away from the lines and labels left of it, as far as these need.
//
// Several such lines back into one box each get a piece of their own left of
// the boxes. The first (the one from the highest source) is the innermost and
// enters the target from below as above. Each further one runs outside it and
// docks at the left wall of the target, in its name row, so no two arrows share
// a place. Lines from one source leave it through a shared exit. Each label
// stands left of its own piece, one row below the label of the line inside.
//
// Groups of different targets that share a source form one family: the group of
// the nearest target runs inside, those of farther targets outside it. A target
// that stands left of its pieces cannot be docked at its left wall, so up to two
// lines enter it from below, side by side next to its centre column, one row
// apart (the outer one below the inner one).
// ============================================================================

import { widenHeader } from './sections.js'
import { splitLines } from '../../core/multiline-draw.js'
import { loopRoom } from '../../core/self-loops.js'
import type { DrawContext } from './draw-context.js'
import { centerX, moveBoxesRight, moveRight, paddedLabelWidth, rightEnd, type PlacedClass } from './layout.js'
import type { DrawnRoute, Route, RouteShape } from './route.js'
import { drawSidewaysRow, putMarker } from './route.js'
import { getTipShape } from './markers.js'
import type { Ports } from './ports.js'
import { drawLabelInFreeRows, boxesBetween } from './two-way-skip.js'
import { drawExitBelow, holds, leavingBelow, reserveRowsBelow } from './side-return-below.js'
import { findRightReturns, planRightReturns } from './side-return-right.js'
import { NO_RESERVE, type LaneReserve } from './lanes.js'
import { H_GAP } from './spacing.js'
import type { ClassDiagram, ClassRelationship } from './types.js'

/** Columns from the vertical piece to the wall of the source: the corner, two line characters and the wall. */
const WALL_DISTANCE = 3

/** Boxes of the levels the line passes. */
const passedBoxes = (rel: ClassRelationship, diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>) =>
  boxesBetween(rel, diagram, levelOf).map(id => placed.get(id)!)

/** Boxes of the levels the line passes that stand in the way of a straight line up from the source's centre column. */
function blockingBoxes(rel: ClassRelationship, diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports): PlacedClass[] {
  const column = ports.fromX.get(rel) ?? centerX(placed.get(rel.from)!)
  return passedBoxes(rel, diagram, levelOf, placed).filter(box => box.x <= column && column < rightEnd(box))
}

/** Column of the left wall of the source and of the boxes in the way: the vertical piece runs left of it. */
const wallColumn = (rel: ClassRelationship, blocking: PlacedClass[], placed: Map<string, PlacedClass>) =>
  Math.min(placed.get(rel.from)!.x, ...blocking.map(box => box.x))

/** Lines up over more than one level. */
const skipsUp = (rel: ClassRelationship, levelOf: Map<string, number>) => rel.from !== rel.to && levelOf.get(rel.to)! < levelOf.get(rel.from)! - 1

/** The lines of a group, the one from the highest source first: its exit row lies above the others, so no later piece crosses it. */
const innermostFirst = (group: ClassRelationship[], levelOf: Map<string, number>, placed: Map<string, PlacedClass>) =>
  [...group].sort((a, b) => levelOf.get(a.from)! - levelOf.get(b.from)! || placed.get(a.from)!.x - placed.get(b.from)!.x)

/** Place of a line among those that enter one target from below, from the inside. */
interface EntryRank {
  rank: number
  count: number
}

/** Lines that enter one target from below, side by side next to its centre column. */
const MAX_ENTRIES_BELOW = 2

/** Does the first line of the group enter its target right of its piece? Then the others dock at the left wall of the target. */
const entersRightOfPiece = (group: ClassRelationship[], diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports) =>
  centerX(placed.get(group[0]!.to)!) > wallColumn(group[0]!, blockingBoxes(group[0]!, diagram, levelOf, placed, ports), placed) - WALL_DISTANCE

/** Every line of the group has a box in its way, and the lines enter the target: the first from below and the others at its wall right of the pieces, or up to two from below. */
function groupLeavesSideways(group: ClassRelationship[], diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports): boolean {
  const entersBelow = group.length <= MAX_ENTRIES_BELOW || entersRightOfPiece(group, diagram, levelOf, placed, ports)
  return group.every(rel => blockingBoxes(rel, diagram, levelOf, placed, ports).length > 0) && entersBelow
}

/** Labeled lines up over more than one level, on no ports (they leave the source at its centre column). */
const sideReturnCandidates = (diagram: ClassDiagram, levelOf: Map<string, number>, ports: Ports) =>
  diagram.relationships.filter(rel => skipsUp(rel, levelOf) && rel.label !== undefined && !ports.fromX.has(rel) && !ports.toX.has(rel))

/** Drop the groups that share a source or target with a line outside all groups, until every group left is free of such lines. */
function withoutOutsiders(groups: ClassRelationship[][], diagram: ClassDiagram, levelOf: Map<string, number>, right: Set<ClassRelationship>): ClassRelationship[][] {
  const members = new Set(groups.flat())
  const sharesWithOutsider = (group: ClassRelationship[]) => diagram.relationships.some(other => skipsUp(other, levelOf) && !members.has(other) && !right.has(other)
    && group.some(rel => other.from === rel.from || other.to === rel.to))
  const kept = groups.filter(group => !sharesWithOutsider(group))
  return kept.length === groups.length ? groups : withoutOutsiders(kept, diagram, levelOf, right)
}

/** Groups that share a source form a family, one list of lines: the group of the nearest target (the lowest level) first, so it runs inside. */
function familiesOf(groups: ClassRelationship[][], levelOf: Map<string, number>): ClassRelationship[][] {
  const families: ClassRelationship[][][] = []
  for (const group of groups) {
    const sources = new Set(group.map(rel => rel.from))
    const [joined, others] = [families.filter(family => family.flat().some(rel => sources.has(rel.from))), families.filter(family => !family.flat().some(rel => sources.has(rel.from)))]
    families.splice(0, families.length, ...others, [...joined.flat(), group])
  }
  return families.map(family => [...family].sort((a, b) => levelOf.get(b[0]!.to)! - levelOf.get(a[0]!.to)!).flat())
}

/**
 * Families of labeled lines up over boxes in their way, on no ports (they leave
 * the source at its centre column): per target a group, innermost line first.
 * A line that shares its source or target with a line outside all groups stays on the old way.
 * The line that runs right of the boxes (side-return-right.ts) belongs to no group.
 */
function findSideReturnGroups(diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports): ClassRelationship[][] {
  const all = sideReturnCandidates(diagram, levelOf, ports)
  const right = findRightReturns(all, diagram, levelOf, placed)
  const candidates = all.filter(rel => !right.has(rel))
  const groups = [...new Set(candidates.map(rel => rel.to))]
    .map(target => innermostFirst(candidates.filter(rel => rel.to === target), levelOf, placed))
    .filter(group => groupLeavesSideways(group, diagram, levelOf, placed, ports))
  return familiesOf(withoutOutsiders(groups, diagram, levelOf, right), levelOf)
}

/** Lines on ports of their own left of `wall`, with the width their labels take right of them. */
function portLinesLeftOf(wall: number, ports: Ports): { column: number; width: number }[] {
  return [...ports.twoWay].filter(rel => ports.fromX.get(rel)! < wall).map(rel => ({ column: ports.fromX.get(rel)!, width: rel.label === undefined ? 1 : paddedLabelWidth(rel.label) }))
}

/** Boxes on the level of `id` beside it. */
const besideBox = (id: string, levelOf: Map<string, number>, placed: Map<string, PlacedClass>) =>
  [...placed.values()].filter(box => box.cls.id !== id && levelOf.get(box.cls.id) === levelOf.get(id))

/**
 * Leftmost column the vertical piece may take: right of the boxes it passes that stand left of `wall`, and of the lines on ports and their labels, with room for its own label between.
 * A piece that docks at the side of its target (`docksAtSide`) also keeps clear of the boxes beside the target.
 */
function leftmostColumn(rel: ClassRelationship, diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports, wall: number, docksAtSide: boolean): number {
  const besideTarget = docksAtSide ? besideBox(rel.to, levelOf, placed).filter(box => box.x < placed.get(rel.to)!.x) : []
  const boxes = [...passedBoxes(rel, diagram, levelOf, placed), ...besideBox(rel.from, levelOf, placed), ...besideTarget].filter(box => box.x < wall)
  const ownWidth = paddedLabelWidth(rel.label!)
  const lines = portLinesLeftOf(wall, ports)
  return Math.max(ownWidth, ...boxes.map(box => rightEnd(box) + 1), ...lines.map(({ column, width }) => column + Math.max(width, ownWidth) + 1))
}

/** Boxes with a line on no ports into `box` from a level above. */
const trunkParents = (box: PlacedClass, diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports) =>
  diagram.relationships.filter(rel => rel.to === box.cls.id && levelOf.get(rel.from)! < levelOf.get(rel.to)! && !ports.fromX.has(rel) && !ports.toX.has(rel))
    .map(rel => placed.get(rel.from)!)

/** The box a box hangs under: its only trunk parent, or its only trunk parent that moved with it (`from` on). */
function hangingParent(parents: PlacedClass[], from: number): PlacedClass | undefined {
  const moved = parents.filter(parent => parent.x >= from)
  return parents.length === 1 ? parents[0] : moved.length === 1 ? moved[0] : undefined
}

/** A line with a column of its own ends at the box: moving the box alone would put the line off its port. */
const hasPorts = (box: PlacedClass, diagram: ClassDiagram, ports: Ports) =>
  diagram.relationships.some(rel => (rel.from === box.cls.id || rel.to === box.cls.id) && (ports.fromX.has(rel) || ports.toX.has(rel)))

/** Leftmost column of `box`: clear of the boxes left of it on its level. */
const clearOfLeftNeighbours = (box: PlacedClass, placed: Map<string, PlacedClass>, levelOf: Map<string, number>) =>
  Math.max(-Infinity, ...[...placed.values()].filter(other => other !== box && other.x < box.x && levelOf.get(other.cls.id) === levelOf.get(box.cls.id))
    .map(other => other.x + other.width + Math.max(H_GAP, loopRoom(other.loops?.plan))))

/** Rightmost column of `box`: clear of the boxes right of it on its level. */
const clearOfRightNeighbours = (box: PlacedClass, placed: Map<string, PlacedClass>, levelOf: Map<string, number>) =>
  Math.min(Infinity, ...[...placed.values()].filter(other => other !== box && other.x > box.x && levelOf.get(other.cls.id) === levelOf.get(box.cls.id))
    .map(other => other.x - Math.max(H_GAP, loopRoom(box.loops?.plan)) - box.width))

/**
 * A box right of the piece may have stood off its parent's column only because
 * a box left of it held it right. Moved away from that box, it hangs under its
 * parent again, so the line between them runs straight. A box with several
 * parents, of which only one moved, hangs under that one, from either side.
 */
function pullBackUnderParents(diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports, from: number, piece: number): void {
  const moved = [...placed.values()].filter(box => box.x >= from).sort((a, b) => levelOf.get(a.cls.id)! - levelOf.get(b.cls.id)!)
  for (const box of moved) {
    const parents = trunkParents(box, diagram, levelOf, placed, ports)
    const parent = hangingParent(parents, from)
    if (parent === undefined || hasPorts(box, diagram, ports)) continue
    const under = centerX(parent) - Math.floor(box.width / 2)
    const fitsLeft = under >= Math.max(piece + WALL_DISTANCE, clearOfLeftNeighbours(box, placed, levelOf))
    if (under < box.x && fitsLeft) box.x = under
    else if (under > box.x && parents.length > 1 && under <= clearOfRightNeighbours(box, placed, levelOf)) box.x = under
  }
}

/** Columns of the pieces left of the first one: each lies left of the label of the piece inside it, and left of its own boxes. */
function pieceOffsets(group: ClassRelationship[], walls: number[]): number[] {
  const offsets = [0]
  for (let i = 1; i < group.length; i++) {
    offsets.push(Math.max(offsets[i - 1]! + paddedLabelWidth(group[i - 1]!.label!) + 1, walls[0]! - walls[i]!))
  }
  return offsets
}

/** The lines of a family by target, in the order of the family. */
const byTarget = (family: ClassRelationship[]) => [...new Set(family.map(rel => rel.to))].map(target => family.filter(rel => rel.to === target))

/** Lines that dock at the left wall of their target: all but the first of a target right of the pieces. */
const dockedLines = (family: ClassRelationship[], diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports) =>
  new Set(byTarget(family).filter(lines => entersRightOfPiece(lines, diagram, levelOf, placed, ports)).flatMap(lines => lines.slice(1)))

/** Lines that share the way below a target with another one (not docked), with their place from the inside: they enter next to the centre column, one row apart. */
function entryRanks(family: ClassRelationship[], docked: Set<ClassRelationship>): Map<ClassRelationship, EntryRank> {
  const ranks = new Map<ClassRelationship, EntryRank>()
  for (const lines of byTarget(family).map(group => group.filter(rel => !docked.has(rel)))) {
    if (lines.length > 1) lines.forEach((rel, rank) => ranks.set(rel, { rank, count: lines.length }))
  }
  return ranks
}

/** Lines down out of the box. */
const linesDown = (box: PlacedClass, diagram: ClassDiagram, levelOf: Map<string, number>) =>
  diagram.relationships.filter(rel => rel.from === box.cls.id && levelOf.get(rel.to)! > levelOf.get(box.cls.id)!)

/** Column of the rightmost line down out of the box, as the box is `width` wide (a line on no port leaves at the centre). */
const lastLineDown = (box: PlacedClass, diagram: ClassDiagram, levelOf: Map<string, number>, ports: Ports, width = box.width) =>
  Math.max(...linesDown(box, diagram, levelOf).map(rel => ports.fromX.get(rel) ?? box.x + Math.floor(width / 2)), box.x)

/**
 * Lines down out of a target with several lines entering from below leave it at its first inner column if none of them has a port,
 * so all arrows fit right of them. With ports they stay where they are.
 */
function moveStems(ranks: Map<ClassRelationship, EntryRank>, diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports): void {
  for (const box of new Set([...ranks.keys()].map(rel => placed.get(rel.to)!))) {
    const leaving = linesDown(box, diagram, levelOf)
    if (leaving.every(rel => !ports.fromX.has(rel))) leaving.forEach(rel => ports.fromX.set(rel, box.x + 1))
  }
}

/** The box gets wide enough for all arrows right of its lines down (the boxes right of it on its level move aside). */
function widenForEntries(ranks: Map<ClassRelationship, EntryRank>, diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports): void {
  for (const [id, count] of new Map([...ranks].map(([rel, { count }]) => [rel.to, count]))) {
    const box = placed.get(id)!
    let width = box.width
    while (box.x + width - 2 < lastLineDown(box, diagram, levelOf, ports, width) + count) width++
    if (width === box.width) continue
    const right = rightEnd(box)
    box.sections = widenHeader(box.sections, width - 4)
    moveBoxesRight([...placed.values()].filter(other => levelOf.get(other.cls.id) === levelOf.get(id) && other.x >= right), width - box.width, diagram, ports)
    box.width = width
  }
}

/** Keep rows below the level of each target with several lines entering from below (once per level): the lines of the outer ones run on the rows under the inner ones. */
function reserveEntryRows(ranks: Map<ClassRelationship, EntryRank>, levelOf: Map<string, number>, reserves: Map<number, LaneReserve>, ports: Ports): void {
  const reserved = new Set([...ports.sideEntry.keys()].map(rel => levelOf.get(rel.to)!))
  for (const level of new Set([...ranks.keys()].map(rel => levelOf.get(rel.to)!))) {
    if (reserved.has(level)) continue
    const reserve = reserves.get(level) ?? NO_RESERVE
    reserves.set(level, { ...reserve, below: reserve.below + MAX_ENTRIES_BELOW })
  }
}

/**
 * Plan the lines that leave sideways: move the boxes right of each family's
 * pieces away far enough from what stands left of them, and record the pieces' columns.
 */
export function makeRoomForSideReturns(diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports, reserves: Map<number, LaneReserve>): void {
  for (const group of findSideReturnGroups(diagram, levelOf, placed, ports)) {
    const docked = dockedLines(group, diagram, levelOf, placed, ports)
    const ranks = entryRanks(group, docked)
    moveStems(ranks, diagram, levelOf, placed, ports)
    widenForEntries(ranks, diagram, levelOf, placed, ports)
    const walls = group.map(rel => wallColumn(rel, blockingBoxes(rel, diagram, levelOf, placed, ports), placed))
    const wall = Math.min(...walls)
    const offsets = pieceOffsets(group, walls)
    const needed = group.map((rel, i) => leftmostColumn(rel, diagram, levelOf, placed, ports, wall, docked.has(rel)) + offsets[i]!)
    const wanted = Math.max(walls[0]! - WALL_DISTANCE, ...needed)
    moveRight(placed, ports, wanted - (walls[0]! - WALL_DISTANCE), wall)
    pullBackUnderParents(diagram, levelOf, placed, ports, wall + wanted - (walls[0]! - WALL_DISTANCE), wanted)
    group.forEach((rel, i) => ports.sideReturn.set(rel, wanted - offsets[i]!))
    docked.forEach(rel => ports.sideDocked.add(rel))
    reserveEntryRows(ranks, levelOf, reserves, ports)
    ranks.forEach((rank, rel) => ports.sideEntry.set(rel, rank))
    reserveBelow(group, levelOf, placed, ports, reserves)
  }
  planRightReturns(findRightReturns(sideReturnCandidates(diagram, levelOf, ports), diagram, levelOf, placed), diagram, levelOf, placed, ports, reserves)
}

/** The lines of the family that leave at the bottom of their source get their rows. */
function reserveBelow(group: ClassRelationship[], levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports, reserves: Map<number, LaneReserve>): void {
  const below = leavingBelow(group, levelOf, placed)
  reserveRowsBelow(below, levelOf, reserves, ports.sideBelow)
  below.forEach(rel => ports.sideBelow.add(rel))
}

/** Row where the line starts its piece: the middle of the source, or the run under it for a line that leaves at the bottom. */
export const exitRow = (r: Route) => r.belowRow ?? r.fromP.y + Math.floor(r.fromP.height / 2)

/** Row where a line that docks at the side enters its target: the name row. */
const dockRow = (r: Route) => r.toP.y + 1

/**
 * From the left wall of the source (its middle row) sideways to the piece, and up it as far as `topY` (exclusive).
 * Two lines of one source share the exit: where a piece starts on the other's row, the corner becomes a junction.
 * A piece does not cover a solid line it crosses.
 */
function drawExitAndPiece(ctx: DrawContext, r: Route, topY: number): void {
  const { canvas } = ctx
  const x = r.sideReturn!
  const exitY = exitRow(r)
  if (r.sideBelow) drawExitBelow(ctx, r)
  else drawExitAtWall(ctx, r)
  for (let y = exitY - 1; y > topY; y--) {
    if (!holds(ctx, x, y, '─')) canvas.set(x, y, r.lineV, 'line')
  }
}

/** From the left wall of the source (its middle row) sideways to the piece, which starts here. */
function drawExitAtWall(ctx: DrawContext, r: Route): void {
  const { canvas, useAscii } = ctx
  const x = r.sideReturn!
  const exitY = exitRow(r)
  for (let column = x; column < r.fromP.x; column++) {
    if (!holds(ctx, column, exitY, '└┴')) canvas.set(column, exitY, r.lineH, 'line')
    else canvas.set(column, exitY, '┴', 'junction')
  }
  if (!useAscii) {
    canvas.set(x, exitY, holds(ctx, x, exitY, '╌─┴') ? '┴' : '└', holds(ctx, x, exitY, '╌─┴') ? 'junction' : 'corner')
    canvas.set(r.fromP.x, exitY, '┤', 'junction')
  }
}

/** Markers of the line: the source's at its exit, the target's at `target` (a tip pointing `tip`). */
function drawEnds(ctx: DrawContext, r: Route, target: { x: number; y: number }, tip: 'up' | 'right'): void {
  for (const { type, at } of r.marker.ends) {
    if (at === 'to') putMarker(ctx, target.x, target.y, getTipShape(type, ctx.useAscii, tip))
    else if (r.sideBelow) putMarker(ctx, r.fromCX, r.fromBY + 1, getTipShape(type, ctx.useAscii, 'up'))
    else ctx.canvas.set(r.fromP.x - 1, exitRow(r), getTipShape(type, ctx.useAscii, 'right'), 'arrow')
  }
}

/**
 * Column where the line enters its target from below: its centre, or right of its stem if several lines enter (see moveStems and widenForEntries).
 * The inner line enters farthest right, so the lines outside it do not cross its run.
 */
const entryColumn = (ctx: DrawContext, r: Route) => r.sideEntry === undefined ? r.toCX : lastLineDown(r.toP, ctx.diagram, ctx.layout.levelOf, ctx.layout.ports) + r.sideEntry.count - r.sideEntry.rank

/** Row of the sideways run below the target: right under it, or one row further down for each line inside. */
const entryRun = (r: Route) => r.toBY + 1 + (r.sideEntry?.rank ?? 0)

/** From the piece sideways to the entry column below the target, ending in the marker. */
function drawEntryBelow(ctx: DrawContext, r: Route): RouteShape {
  const [x, entryX, runY] = [r.sideReturn!, entryColumn(ctx, r), entryRun(r)]
  drawExitAndPiece(ctx, r, runY)
  drawSidewaysRow(ctx, r, x, entryX, runY)
  for (let y = r.toBY + 2; y < runY; y++) ctx.canvas.set(entryX, y, r.lineV, 'line')
  drawEnds(ctx, r, { x: entryX, y: r.toBY + 1 }, 'up')
  return { sourcePiece: { x, lo: exitRow(r), hi: exitRow(r) - 1 }, targetPiece: { x, lo: runY + 1, hi: exitRow(r) - 1 }, bendY: runY, spanFrom: x, spanTo: entryX }
}

/** From the piece up to the name row of the target and sideways into its left wall, ending in the marker. */
function drawEntryAtSide(ctx: DrawContext, r: Route): RouteShape {
  const { canvas, useAscii } = ctx
  const x = r.sideReturn!
  const entryY = dockRow(r)
  drawExitAndPiece(ctx, r, entryY)
  for (let column = x; column < r.toP.x; column++) canvas.set(column, entryY, r.lineH, 'line')
  if (!useAscii) canvas.set(x, entryY, '┌', 'corner')
  // Without a marker at the target the line meets its wall like the exit at the source: as a junction.
  if (!useAscii && !r.marker.ends.some(end => end.at === 'to')) canvas.set(r.toP.x, entryY, '┤', 'junction')
  drawEnds(ctx, r, { x: r.toP.x - 1, y: entryY }, 'right')
  return { sourcePiece: { x, lo: exitRow(r), hi: exitRow(r) - 1 }, targetPiece: { x, lo: entryY + 1, hi: exitRow(r) - 1 }, bendY: entryY, spanFrom: x, spanTo: r.toP.x - 1 }
}

/** The line leaves the source at its left wall and runs up its piece, then enters the target from below, or at its left wall if another line back took the way below. */
export const drawSideReturnRoute = (ctx: DrawContext, r: Route): RouteShape => r.sideDocked ? drawEntryAtSide(ctx, r) : drawEntryBelow(ctx, r)

/** The labels of the lines of the same target that run inside `d`'s piece. */
const labelsInside = (d: DrawnRoute, drawn: DrawnRoute[]) =>
  drawn.filter(other => other.route.sideReturn !== undefined && other.route.rel.to === d.route.rel.to && other.route.sideReturn > d.route.sideReturn!)

/** The label stands left of the vertical piece, on the first row from its middle where it fits, and below the labels of the lines inside (drawn first, whatever the order of the lines). */
export function drawSideReturnLabel(ctx: DrawContext, d: DrawnRoute, drawn: DrawnRoute[]): void {
  if (d.labelY !== undefined) return
  const inside = labelsInside(d, drawn)
  for (const other of inside) drawSideReturnLabel(ctx, other, drawn)
  const below = inside.length === 0 ? undefined : Math.max(...inside.map(other => other.labelY! + splitLines(other.route.rel.label!).length))
  const piece = d.shape!.targetPiece
  d.labelY = drawLabelInFreeRows(ctx, d.route.rel.label!, piece.x - paddedLabelWidth(d.route.rel.label!), piece.lo, piece.hi, below)
}
