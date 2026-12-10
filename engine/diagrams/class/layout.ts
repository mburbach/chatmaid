// ============================================================================
// Class diagram layout
//
// Decides where everything goes: box sizes from the section text, a level
// per class (levels.ts), a position per box, and the size of the canvas.
// Level-based top-down: each level is a row, boxes in a row sit side by side.
// ============================================================================

import type { ClassDiagram, ClassNode, ClassRelationship } from './types.js'
import { buildClassSections, widenHeader } from './sections.js'
import { assignLevels } from './levels.js'
import { H_GAP, V_GAP } from './spacing.js'
import { boxesBetween, findTwoWaySkipLines } from './two-way-skip.js'
import { cardinalityGapExtras, cardinalityReach } from './cardinality.js'
import { laneReserves, NO_RESERVE, planLanes, type Lane, type LaneReserve } from './lanes.js'
import { anchoredTrunkShifts, assignPorts, followAnchors, ownGapExtras, ownLabelReach, portSpans, skipLineReach, skipLines, trunkShifts, widthForSpan, type FollowAnchor, type BoxReach, type PlannedDiagram, type Ports } from './ports.js'
import { checkBudget } from '../../core/budget.js'
import { splitLines } from '../../core/multiline-draw.js'
import { loopRoom, padSections } from '../../core/self-loops.js'
import { leftLabelShift } from './left-two-way.js'
import { makeRoomForSideReturns } from './side-return.js'
import { planAnchorRooms } from './two-way-columns.js'
import { splitSelfRelationships, type BoxLoops } from './self-loops.js'

/** Positioned class node on the canvas */
export interface PlacedClass {
  cls: ClassNode
  sections: string[][]
  x: number
  y: number
  width: number
  height: number
  /** Relationships of the class to itself and the room they take right of the box. */
  loops?: BoxLoops
  /** Columns the line column of the box's ports lies left of its centre column (see trunkShifts in ports.ts). */
  trunkShift?: number
  /** Columns the line column of the trunk of its lines to lower boxes lies left of its centre column: its children stand under that column. */
  outShift?: number
}

/** Rows covered by all boxes of one level, and the rows kept free around them for lines between its boxes. */
export interface LevelBand {
  top: number
  bottom: number
  reserve: LaneReserve
}

export interface ClassLayout {
  /** Placed boxes by class id, in level order (drawing order). */
  placed: Map<string, PlacedClass>
  /** Level of each class id. */
  levelOf: Map<string, number>
  /** Top and bottom row of each level, index = level (undefined for an empty level). */
  levelBands: (LevelBand | undefined)[]
  /** Connection points of the lines that do not use the centre column. */
  ports: Ports
  /** Lane of each line between boxes of one level. */
  lanes: Map<ClassRelationship, Lane>
  /** Canvas size, including the extra room for relationship lines. */
  width: number
  height: number
}


/**
 * Compute box positions and canvas size for a class diagram. A skip line that
 * goes left of the boxes it passes needs the placed boxes to be sure of its
 * way: where a placed one has none, the layout is drawn again without it.
 */
export function computeClassLayout(diagram: ClassDiagram): ClassLayout {
  const noLeftSkip = new Set<ClassRelationship>()
  for (;;) {
    checkBudget()
    const layout = drawnWithAnchorRooms(diagram, noLeftSkip)
    const blocked = [...layout.ports.skipLeft].filter(rel => !leftSkipHasWay(layout, diagram, rel))
    if (blocked.length === 0) return layout
    blocked.forEach(rel => noLeftSkip.add(rel))
  }
}

/**
 * Two-way lines over crowded levels have the room of their ports fixed by the
 * boxes of a first drawing, so the boxes at their ends are no wider than their
 * ports. The second drawing is kept where those lines still run straight.
 */
function drawnWithAnchorRooms(diagram: ClassDiagram, noLeftSkip: Set<ClassRelationship>): ClassLayout {
  const first = layoutDiagram({ ...diagram, noLeftSkip })
  const anchorRooms = planAnchorRooms(first, diagram)
  if (anchorRooms.size === 0) return first
  const second = layoutDiagram({ ...diagram, noLeftSkip, anchorRooms })
  return [...anchorRooms.keys()].every(rel => runsStraightInBoxes(second, rel)) ? second : first
}

/** Both ends of the line lie on one column, and every end within its box. */
function runsStraightInBoxes({ ports, placed }: ClassLayout, rel: ClassRelationship): boolean {
  const [from, to] = [ports.fromX.get(rel), ports.toX.get(rel)]
  const within = (x: number | undefined, id: string) => x !== undefined && x > placed.get(id)!.x && x < placed.get(id)!.x + placed.get(id)!.width - 1
  return from === to && within(from, rel.from) && within(to, rel.to)
}

/**
 * The line runs down inside its target and left of the source's column, with
 * a blank column to the boxes it passes and to those left of its source.
 */
function leftSkipHasWay(layout: ClassLayout, diagram: ClassDiagram, rel: ClassRelationship): boolean {
  const { placed, levelOf, ports } = layout
  const [source, target] = [placed.get(rel.from)!, placed.get(rel.to)!]
  const column = ports.toX.get(rel)!
  const passed = boxesBetween(rel, diagram, levelOf).map(id => placed.get(id)!)
  const besideSource = [...placed.values()].filter(box => box !== source && levelOf.get(box.cls.id) === levelOf.get(rel.from) && box.x < source.x)
  const clearOf = (box: PlacedClass) => column < box.x - 1 || column > box.x + box.width
  const insideTarget = column > target.x && column < target.x + target.width - 1
  return insideTarget && column <= centerX(source) && [...passed, ...besideSource].every(clearOf)
}

function layoutDiagram(fullDiagram: PlannedDiagram): ClassLayout {
  const { routed: diagram, loops } = splitSelfRelationships(fullDiagram)
  const levelOf = assignLevels(diagram)
  const levelGroups = groupByLevel(diagram, levelOf)
  const lanes = planLanes(diagram, levelOf)
  const reserves = laneReserves(levelOf, lanes)
  const boxReach = boxReaches(diagram, levelOf, loops)
  const placed = placeByLevel(diagram, levelGroups, levelOf, loops, boxReach)
  const ports = assignPorts(diagram, levelOf, centersOf(placed), boxReach)
  moveRight(placed, ports, leftLabelShift(ports))
  makeRoomForSideReturns(diagram, levelOf, placed, ports, reserves)
  assignRows(diagram, levelGroups, levelOf, placed, reserves, ports)
  const bands = levelBands(levelGroups, placed, reserves)
  return { placed, levelOf, levelBands: bands, ports, lanes, ...canvasSize(placed, bands) }
}

/** Move the boxes and the port columns from column `from` on right, to make room left of them. */
export function moveRight(placed: Map<string, PlacedClass>, ports: Ports, columns: number, from = 0): void {
  if (columns === 0) return
  for (const box of placed.values()) if (box.x >= from) box.x += columns
  for (const columnsOf of [ports.fromX, ports.toX, ports.sideReturn]) for (const [rel, x] of columnsOf) if (x >= from) columnsOf.set(rel, x + columns)
}

/** Move `boxes` right, with the columns their lines leave and enter them on. */
export function moveBoxesRight(boxes: PlacedClass[], columns: number, diagram: ClassDiagram, ports: Ports): void {
  const ids = new Set(boxes.map(box => box.cls.id))
  for (const box of boxes) box.x += columns
  for (const rel of diagram.relationships) {
    if (ids.has(rel.from) && ports.fromX.has(rel)) ports.fromX.set(rel, ports.fromX.get(rel)! + columns)
    if (ids.has(rel.to) && ports.toX.has(rel)) ports.toX.set(rel, ports.toX.get(rel)! + columns)
  }
}

/** Box size from the section text, as drawMultiBox lays it out. */
function measureBox(sections: string[][]): { width: number; height: number } {
  let maxTextW = 0
  for (const section of sections) {
    for (const line of section) maxTextW = Math.max(maxTextW, line.length)
  }
  const width = maxTextW + 4 // 2 border + 2 padding

  let totalLines = 0
  for (const section of sections) totalLines += Math.max(section.length, 1)
  const height = totalLines + (sections.length - 1) + 2 // section lines + dividers + top/bottom border
  return { width, height }
}

/** Columns a box takes right of its centre column, loops included, for a box of this size. */
function reachOf(width: number, loops: BoxLoops | undefined): number {
  return Math.ceil(width / 2) + (loops?.plan.extent ?? 0)
}

/**
 * Columns each box takes right of its centre column, from the same sizes
 * placeByLevel gives it. The ports of a box widen it, and the room of a skip
 * port depends on the boxes it passes, so the first estimate (from the boxes'
 * text and loops) only serves to plan those ports.
 */
function boxReaches(diagram: ClassDiagram, levelOf: Map<string, number>, loops: Map<string, BoxLoops>): BoxReach {
  const reachWith = (spans: Map<string, number>): BoxReach =>
    new Map(diagram.classes.map(cls => {
      const { width } = sizeBox(cls, spans.get(cls.id), loops.get(cls.id))
      return [cls.id, { right: reachOf(width, loops.get(cls.id)), width }]
    }))
  return reachWith(portSpans(diagram, levelOf, reachWith(new Map())))
}

/**
 * Text sections and size of a box, wide enough for ports `portSpan` columns
 * apart (if any) and high enough for its loops (if any).
 */
function sizeBox(cls: ClassNode, portSpan: number | undefined, loops: BoxLoops | undefined): { sections: string[][]; width: number; height: number } {
  let sections = buildClassSections(cls)
  const natural = measureBox(sections)
  const width = portSpan === undefined ? natural.width : widthForSpan(natural.width, portSpan)
  if (portSpan !== undefined) sections = widenHeader(sections, width - 4)
  if (!loops) return { sections, width, height: natural.height }
  return { sections: padSections(sections, loops.plan.height), width, height: Math.max(natural.height, loops.plan.height) }
}

/** Class ids grouped by level, index = level. */
function groupByLevel(diagram: ClassDiagram, level: Map<string, number>): string[][] {
  const maxLevel = Math.max(...[...level.values()], 0)
  const levelGroups: string[][] = Array.from({ length: maxLevel + 1 }, () => [])
  for (const cls of diagram.classes) {
    levelGroups[level.get(cls.id)!]!.push(cls.id)
  }
  return levelGroups
}

/** Each level is a row, classes in a row are spaced horizontally. Rows follow in assignRows. */
function placeByLevel(diagram: ClassDiagram, levelGroups: string[][], levelOf: Map<string, number>, loops: Map<string, BoxLoops>, boxReach: BoxReach): Map<string, PlacedClass> {
  const classById = new Map<string, ClassNode>()
  for (const cls of diagram.classes) classById.set(cls.id, cls)

  const portRoom = portSpans(diagram, levelOf, boxReach)
  const shifts = trunkShifts(diagram, levelOf, boxReach)
  const outShifts = anchoredTrunkShifts(diagram, levelOf, boxReach)
  const placed = new Map<string, PlacedClass>()
  for (const group of levelGroups) {
    let currentX = 0
    for (const id of group) {
      checkBudget()
      const cls = classById.get(id)!
      const { sections, width, height } = sizeBox(cls, portRoom.get(id), loops.get(id))
      placed.set(id, { cls, sections, x: currentX, y: 0, width, height, loops: loops.get(id), trunkShift: shifts.get(id), outShift: outShifts.get(id) })
      currentX += width + H_GAP
    }
  }
  alignUnderNeighbours(diagram, levelGroups, levelOf, placed, boxReach)
  return placed
}

/** Stack the levels top to bottom, with extra room where a tall label needs it. */
function assignRows(diagram: ClassDiagram, levelGroups: string[][], levelOf: Map<string, number>, placed: Map<string, PlacedClass>, reserves: Map<number, LaneReserve>, ports: Ports): void {
  const extra = labelGapExtras(diagram, levelOf, placed, ports)
  let currentY = 0
  levelGroups.forEach((group, level) => {
    if (group.length === 0) return
    const reserve = reserves.get(level) ?? NO_RESERVE
    const maxH = Math.max(...group.map(id => placed.get(id)!.height))
    currentY += reserve.above
    for (const id of group) placed.get(id)!.y = currentY
    currentY += maxH + reserve.below + V_GAP + (extra.get(level) ?? 0)
  })
}

/**
 * Extra rows in the gap before a bent line's target, so a multi-line label
 * fits beside the vertical piece: two rows per label line besides the bend.
 */
function labelGapExtras(diagram: ClassDiagram, levelOf: Map<string, number>, placed: Map<string, PlacedClass>, ports: Ports): Map<number, number> {
  const bentGaps = new Set<number>()
  for (const rel of diagram.relationships) {
    checkBudget()
    if (levelOf.get(rel.from) !== levelOf.get(rel.to) && isBent(rel, placed)) bentGaps.add(bendGap(rel, levelOf))
  }
  const extra = new Map<number, number>()
  for (const rel of diagram.relationships) {
    checkBudget()
    if (levelOf.get(rel.from) === levelOf.get(rel.to)) continue
    const lineCount = rel.label ? splitLines(rel.label).length : 0
    const gap = bendGap(rel, levelOf)
    const rows = bentGaps.has(gap) ? 2 * (lineCount - 1) : straightLabelExtra(rel, lineCount, placed)
    if (lineCount >= 2) raiseTo(extra, gap, rows)
  }
  for (const [gap, rows] of cardinalityGapExtras(diagram, levelOf, rel => bendGap(rel, levelOf))) raiseTo(extra, gap, rows)
  for (const [gap, rows] of ownGapExtras(diagram, levelOf, V_GAP, ports)) raiseTo(extra, gap, rows)
  return extra
}

function raiseTo(extra: Map<number, number>, gap: number, rows: number): void {
  extra.set(gap, Math.max(extra.get(gap) ?? 0, rows))
}

/**
 * Extra rows for a multi-line label on a straight line that has a
 * cardinality: the label lines must fit between the two cardinality rows.
 */
function straightLabelExtra(rel: ClassRelationship, lineCount: number, placed: Map<string, PlacedClass>): number {
  const hasCardinality = rel.fromCardinality !== undefined || rel.toCardinality !== undefined
  return hasCardinality && !isBent(rel, placed) ? 2 * Math.floor(lineCount / 2) : 0
}

function isBent(rel: ClassRelationship, placed: Map<string, PlacedClass>): boolean {
  const from = placed.get(rel.from)
  const to = placed.get(rel.to)
  return from !== undefined && to !== undefined && centerX(from) !== centerX(to)
}

/** Gap (indexed by the level above it) holding the bend: the one right before the target. */
function bendGap(rel: ClassRelationship, levelOf: Map<string, number>): number {
  const fromLevel = levelOf.get(rel.from) ?? 0
  const toLevel = levelOf.get(rel.to) ?? 0
  return fromLevel < toLevel ? toLevel - 1 : toLevel
}

/** Column where a line enters or leaves a box: the middle, rounded down. */
export function centerX(box: { x: number; width: number }): number {
  return box.x + Math.floor(box.width / 2)
}

/** Left edge that puts a box of this width on the given centre column. */
function leftEdgeFor(center: number, width: number): number {
  return center - Math.floor(width / 2)
}

/**
 * Each box moves under the mean centre of its neighbours in earlier levels,
 * so children hang below their parents. The result starts at column 0.
 */
function alignUnderNeighbours(diagram: ClassDiagram, levelGroups: string[][], levelOf: Map<string, number>, placed: Map<string, PlacedClass>, boxReach: BoxReach): void {
  const earlier = new Set<string>()
  const reach = labelReach(diagram, levelOf, boxReach)
  const neighbours = neighbourIds(diagram, levelOf)
  const upperEnds = upperEndOfTwoWayLines(diagram, levelOf)
  const anchors = followAnchors(diagram, levelOf, boxReach)
  for (const group of levelGroups) {
    const wanted = new Map<string, number>()
    checkBudget()
    for (const id of group) wanted.set(id, wantedCenter(id, neighbours, earlier, placed, upperEnds, anchors.get(id)))
    placeRow(group, wanted, reach, placed)
    for (const id of group) earlier.add(id)
  }
  shiftToOrigin(placed)
}

/** Ids of the boxes each box has a relationship with, except over skip lines: those do not pull their target towards the source. */
function neighbourIds(diagram: ClassDiagram, levelOf: Map<string, number>): Map<string, string[]> {
  const neighbours = new Map<string, string[]>()
  const skipping = skipLines(diagram, levelOf)
  for (const { from, to } of diagram.relationships.filter(rel => !skipping.has(rel))) {
    neighbours.set(from, [...(neighbours.get(from) ?? []), to])
    neighbours.set(to, [...(neighbours.get(to) ?? []), from])
  }
  return neighbours
}

/** For the lower end of each two-way skip line, its upper end: both stand on one column, so the line runs straight. */
function upperEndOfTwoWayLines(diagram: ClassDiagram, levelOf: Map<string, number>): Map<string, string> {
  const ends = [...findTwoWaySkipLines(diagram, levelOf).keys()].map(rel => (levelOf.get(rel.from)! < levelOf.get(rel.to)! ? [rel.to, rel.from] : [rel.from, rel.to]))
  return new Map(ends as [string, string][])
}

/** Centre of the upper end of a two-way line if it is placed, else the mean centre of the box's neighbours in earlier levels, or its own centre without any. */
function wantedCenter(id: string, neighbours: Map<string, string[]>, earlier: Set<string>, placed: Map<string, PlacedClass>, upperEnds: Map<string, string>, anchor: FollowAnchor | undefined): number {
  if (anchor !== undefined) return leftmostFollowedCenter(anchor, placed) + Math.floor((followedSpread(anchor, placed) + anchor.reach) / 2)
  const upper = upperEnds.get(id)
  if (upper !== undefined && earlier.has(upper)) return centerX(placed.get(upper)!) - (placed.get(upper)!.outShift ?? 0) + (placed.get(id)!.trunkShift ?? 0)
  const centers = (neighbours.get(id) ?? []).filter(other => earlier.has(other)).map(other => centerX(placed.get(other)!) - (placed.get(other)!.outShift ?? 0))
  const shift = placed.get(id)!.trunkShift ?? 0
  if (centers.length === 0) return centerX(placed.get(id)!) + shift
  return Math.floor(centers.reduce((sum, c) => sum + c, 0) / centers.length) + shift
}

/** Centre column of the leftmost box a box with follow ports follows. */
const leftmostFollowedCenter = (anchor: FollowAnchor, placed: Map<string, PlacedClass>) => Math.min(...anchor.followed.map(id => centerX(placed.get(id)!)))

/** Columns between the centres of the outer boxes a box with follow ports follows. */
const followedSpread = (anchor: FollowAnchor, placed: Map<string, PlacedClass>) =>
  Math.max(...anchor.followed.map(id => centerX(placed.get(id)!))) - leftmostFollowedCenter(anchor, placed)

/** Place one level left to right by wanted centre, pushing boxes right on overlap. */
function placeRow(group: string[], wanted: Map<string, number>, reach: Map<string, number>, placed: Map<string, PlacedClass>): void {
  const order = [...group].sort((a, b) => wanted.get(a)! - wanted.get(b)!)
  let minX = -Infinity
  let previous: PlacedClass | undefined
  for (const block of groupByWish(order, wanted)) {
    const first = placed.get(block[0]!)!
    if (previous) minX = leftOfNext(previous.x, previous, first, reach)
    previous = placeBlock(block, wanted.get(block[0]!)!, minX, reach, placed)
  }
}

/** Padded width of the widest line of a label. */
export function paddedLabelWidth(label: string): number {
  return Math.max(...splitLines(label).map(line => line.length)) + 2
}

/** Per box: width of its widest label on a line to another level (0 if none). */
function labelReach(diagram: ClassDiagram, levelOf: Map<string, number>, boxReach: BoxReach): Map<string, number> {
  const reach = new Map<string, number>()
  for (const rel of diagram.relationships) {
    if (!rel.label || levelOf.get(rel.from) === levelOf.get(rel.to)) continue
    for (const id of [rel.from, rel.to]) {
      reach.set(id, Math.max(reach.get(id) ?? 0, paddedLabelWidth(rel.label)))
    }
  }
  for (const [id, width] of cardinalityReach(diagram)) reach.set(id, Math.max(reach.get(id) ?? 0, width))
  for (const [id, width] of ownLabelReach(diagram, levelOf, boxReach)) reach.set(id, Math.max(reach.get(id) ?? 0, width))
  for (const [id, width] of skipLineReach(diagram, levelOf, boxReach)) reach.set(id, Math.max(reach.get(id) ?? 0, width))
  return reach
}

/**
 * Leftmost x of the next box: H_GAP between the edges, and far enough that the
 * previous box's label fits between the two centre lines.
 */
function leftOfNext(previousX: number, previous: PlacedClass, next: PlacedClass, reach: Map<string, number>): number {
  const labelRoom = previousX + Math.floor(previous.width / 2) + (reach.get(previous.cls.id) ?? 0) + 2
  return Math.max(previousX + previous.width + Math.max(H_GAP, loopRoom(previous.loops?.plan)), labelRoom - Math.floor(next.width / 2))
}

/** Neighbouring boxes with the same wanted centre, to be placed as one block. */
function groupByWish(order: string[], wanted: Map<string, number>): string[][] {
  const blocks: string[][] = []
  for (const id of order) {
    const last = blocks[blocks.length - 1]
    if (last && wanted.get(last[0]!) === wanted.get(id)) last.push(id)
    else blocks.push([id])
  }
  return blocks
}

/** Centre a block of boxes on a column, not left of minX. Returns the last box. */
function placeBlock(block: string[], center: number, minX: number, reach: Map<string, number>, placed: Map<string, PlacedClass>): PlacedClass {
  const boxes = block.map(id => placed.get(id)!)
  const offsets = [0]
  for (let i = 1; i < boxes.length; i++) {
    offsets.push(leftOfNext(offsets[i - 1]!, boxes[i - 1]!, boxes[i]!, reach))
  }
  const last = boxes.length - 1
  const blockWidth = offsets[last]! + boxes[last]!.width
  const x0 = Math.max(leftEdgeFor(center, blockWidth), minX)
  boxes.forEach((box, i) => { box.x = x0 + offsets[i]! })
  return boxes[last]!
}

/** Move everything so the leftmost box starts at column 0. */
function shiftToOrigin(placed: Map<string, PlacedClass>): void {
  const leftmost = Math.min(...[...placed.values()].map(p => p.x))
  for (const box of placed.values()) box.x -= leftmost
}

/** Top and bottom row of the boxes of each level, with the rows kept free around them. */
function levelBands(levelGroups: string[][], placed: Map<string, PlacedClass>, reserves: Map<number, LaneReserve>): (LevelBand | undefined)[] {
  return levelGroups.map((group, level) => {
    if (group.length === 0) return undefined
    const boxes = group.map(id => placed.get(id)!)
    return { top: boxes[0]!.y, bottom: Math.max(...boxes.map(b => b.y + b.height - 1)), reserve: reserves.get(level) ?? NO_RESERVE }
  })
}

/** Rightmost column of a box and of its loops. */
export const rightEnd = (box: PlacedClass) => box.x + box.width + (box.loops?.plan.extent ?? 0)

/** Centre column of every box. */
function centersOf(placed: Map<string, PlacedClass>): Map<string, number> {
  return new Map([...placed].map(([id, box]) => [id, centerX(box)]))
}

function canvasSize(placed: Map<string, PlacedClass>, bands: (LevelBand | undefined)[]): { width: number; height: number } {
  let width = 0
  let height = 0
  for (const p of placed.values()) {
    width = Math.max(width, p.x + p.width + (p.loops ? p.loops.plan.extent : 0))
    height = Math.max(height, p.y + p.height)
  }
  const laneBottom = Math.max(...bands.map(band => (band ? band.bottom + band.reserve.below + 1 : 0)))
  // Extra space for relationship lines that may go below/beside
  return { width: width + 4, height: Math.max(height + 2, laneBottom) }
}
