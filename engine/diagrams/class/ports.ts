// ============================================================================
// Class diagram connection points (ports)
//
// Lines normally leave and enter a box at its centre column. A labeled line
// whose two vertical pieces would both be shared with other lines has no
// piece of its own to carry the label. Such a line gets its own port on the
// source box and its own port on the target box and runs separately down to
// the shared bend row (the "own line"). The unlabeled lines of a box keep one
// shared port, the "trunk". Box widths and gap rows are reserved in the
// layout; drawing only reads the columns planned here.
//
// A line that skips levels and enters a box together with a decorated line
// (label, or cardinality at the target) from the level above would share that
// line's last piece and run into its label. It gets an own port on the target
// box, right of all others, and runs down into it on its own column, apart from
// the boxes in its way and from the label. Such a box is placed with its other
// ports' column under its neighbours, so those lines stay straight.
//
// A line that detours round the only child of its source into a box that
// other lines enter on a shared trunk, or that takes a line of own ports from
// the level above, gets such an own port as well, so it does not end sideways
// in their arrow. Which lines get one: skip-lines.ts. Boxes beside the skip
// line keep clear of it (skipLineReach), and the target is placed under the
// lines that feed it, not under the sources of its skip lines.
//
// Where a box declared after the source sends lines down on the source's level,
// the skip line cannot leave to the right. It then gets its port left of the
// trunk, if nothing stands left of the source and the boxes it passes lie right
// of its column (findLeftSkipLines in skip-lines.ts). The layout checks this on
// the placed boxes and draws again without the left port where it fails.
//
// Two lines in opposite directions between the same two boxes over several
// levels (two-way-skip.ts) get an own port on both boxes each, right of the
// trunk, which keeps the centre column. Both boxes widen for them and the lines
// run straight on two columns past the boxes in between.
//
// Two or more lines between the same two boxes on neighbouring levels, in
// either direction, are a "pair". Each of them gets an own port on both boxes,
// side by side and centred on the box, so every line runs straight and its
// label stands on it. Other ports of the box lie outside the pair.
// ============================================================================

import { splitLines } from '../../core/multiline-draw.js'
import type { ClassDiagram, ClassRelationship } from './types.js'
import { downLines, findDetouringSkipLines, findLeftSkipLines, findSkipLines } from './skip-lines.js'
import { H_GAP } from './spacing.js'
import { findFollowLines, findTwoWaySkipLines } from './two-way-skip.js'
import { findLeftTwoWayLines, leftClearance } from './left-two-way.js'

export type Side = 'out' | 'in'

const SIDES: Side[] = ['out', 'in']
/** Columns between two ports at least: one line column, one empty column. */
export const MIN_PORT_GAP = 2
/** Rows an own line needs besides its label: a line row above and below the text. */
const LABEL_FRAME_ROWS = 2
/** Columns from a line to the next line right of its label: the label's padding and one blank column. */
export const LABEL_GAP = 3
/** Columns added to twice the reach of a box that stands right of a skip port: from the port to the box's centre (its reach), the box's own reach, a blank column and the line column, less the edge column counted twice. */
const SKIP_BOX_CLEARANCE = 3
/** Columns a box that stands off the centre of its ports keeps beyond them in its span, so a line column does not touch its border. */
const OFF_CENTER_MARGIN = 2
/** Upper bound of rounds that match the anchored ports of both ends of a line. */
const MAX_ALIGN_PASSES = 50

/** One port of a box: an own line, or the trunk of all other lines on that side. */
interface Port {
  rels: ClassRelationship[]
  own: boolean
  /** An own port of a line between two boxes that have more than one line (labeled or not). */
  pair: boolean
  /** The port of a level-skipping line at its target: right of all other ports, or left of them (`left`). */
  skip: boolean
  /** A skip port on the left side: its line passes left of the boxes it skips (see findLeftSkipLines). */
  left: boolean
  /** The port of a line of a two-way skip pair (two-way-skip.ts): on both its boxes, right of the trunk, which keeps the centre column. */
  anchored: boolean
  /** The port of a line to a box that a two-way skip line passes (two-way-skip.ts): it lies under that box. */
  follow: boolean
  /** Follow port: width of the box it follows. */
  followWidth: number
  /** Skip port: columns from the port before it at least, to clear the lines, labels and boxes beside it. */
  room: number
  /** An anchored port whose room the layout fixed from a first drawing (two-way-columns.ts): both ends of its line lie on one column whatever the boxes' centres. */
  fixed: boolean
}

/** The ports of one side of one box. */
interface BoxSide {
  box: string
  side: Side
  ports: Port[]
  /** No line of the box lies on its other side: its ports need not be centred, the box stands where they are. */
  oneSided: boolean
}

/** Which of the own rows of its gap an own line runs on, and how many rows the gap holds (0: the line runs straight, no row is reserved). */
export interface OwnRow {
  slot: number
  count: number
}

/** The room of fixed anchored ports, by line and box: columns from the port before it on that side of the box. */
export type AnchorRooms = ReadonlyMap<ClassRelationship, ReadonlyMap<string, number>>

export interface Ports {
  /** Column where a line leaves its source / enters its target (absent: centre column). */
  fromX: Map<ClassRelationship, number>
  toX: Map<ClassRelationship, number>
  /** Own lines with the row they run on. */
  own: Map<ClassRelationship, OwnRow>
  /** Lines that enter their target on an own port after skipping levels. */
  skip: Set<ClassRelationship>
  /** The skip lines whose port lies left of the trunk of their target. */
  skipLeft: Set<ClassRelationship>
  /** Lines of a two-way skip pair: they run on own ports at both ends. */
  twoWay: Set<ClassRelationship>
  /** The two-way lines whose ports lie left of the trunk of their boxes (see left-two-way.ts). */
  twoWayLeft: Set<ClassRelationship>
  /** Lines from the ends of a two-way line to the crowded levels it passes. */
  follow: Set<ClassRelationship>
  /** Lines back over boxes that leave their source at its left wall, with the column of their vertical piece (see side-return.ts). Filled by the layout once the boxes are placed. */
  sideReturn: Map<ClassRelationship, number>
  /** Lines back that leave their source at its right wall and run up right of the boxes, with the column of their vertical piece (see side-return-right.ts). */
  sideRight: Map<ClassRelationship, number>
  /** Those lines back that dock at the left wall of their target, because another line back enters it from below. */
  sideDocked: Set<ClassRelationship>
  /** Lines back that enter their target from below next to other such lines, with their place from the inside (see side-return.ts). */
  sideEntry: Map<ClassRelationship, { rank: number; count: number }>
  /** Those lines back that leave the bottom of their source, because another source on its level lies left of it (see side-return-below.ts). */
  sideBelow: Set<ClassRelationship>
  /** Gaps (indexed by the level above) that hold own lines which bend. */
  ownGaps: Set<number>
  /** Own gaps that a line running upwards crosses: they keep one more row free for it. */
  spareGaps: Set<number>
}

const otherEnd = (rel: ClassRelationship, box: string) => (rel.from === box ? rel.to : rel.from)
const cardinalityAt = (rel: ClassRelationship, box: string) => (rel.from === box ? rel.fromCardinality : rel.toCardinality)
const labelLines = (rel: ClassRelationship) => (rel.label === undefined ? [] : splitLines(rel.label))
export const labelWidth = (rel: ClassRelationship) => Math.max(0, ...labelLines(rel).map(line => line.length))
const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0)

export const isDown = (rel: ClassRelationship, levelOf: Map<string, number>) => levelOf.get(rel.from)! < levelOf.get(rel.to)!

/** The box a line touches on this side: lines leave the upper box at its bottom and enter the lower box at its top. */
export function boxAt(rel: ClassRelationship, side: Side, levelOf: Map<string, number>): string {
  const upper = isDown(rel, levelOf) ? rel.from : rel.to
  return side === 'out' ? upper : otherEnd(rel, upper)
}

/** The gap (indexed by the level above) a line between neighbouring levels runs in. */
const gapOf = (rel: ClassRelationship, levelOf: Map<string, number>) => Math.min(levelOf.get(rel.from)!, levelOf.get(rel.to)!)

/** Lines between the same two boxes as another line, if the boxes are on neighbouring levels. */
function findPairLines(diagram: ClassDiagram, levelOf: Map<string, number>): Set<ClassRelationship> {
  const neighbouring = diagram.relationships.filter(rel => Math.abs(levelOf.get(rel.from)! - levelOf.get(rel.to)!) === 1)
  const boxes = (rel: ClassRelationship) => [rel.from, rel.to].sort().join('|')
  const counts = new Map<string, number>()
  for (const rel of neighbouring) counts.set(boxes(rel), (counts.get(boxes(rel)) ?? 0) + 1)
  return new Set(neighbouring.filter(rel => counts.get(boxes(rel))! > 1))
}

/** The kinds of lines that need ports, worked out once per diagram. */
interface LineSets {
  /** Lines of a pair: between the same two boxes as another line, on neighbouring levels. */
  pair: Set<ClassRelationship>
  /** Labeled lines out of a fork. */
  fork: Set<ClassRelationship>
  /** Lines that skip levels on an own port at their target, with the boxes they pass. */
  skip: Map<ClassRelationship, string[]>
  /** Skip lines whose port lies left of the trunk of their target: they pass left of the boxes. */
  skipLeft: Set<ClassRelationship>
  /** Lines of a two-way skip pair, with the boxes they pass. */
  twoWay: Map<ClassRelationship, string[]>
  /** Two-way lines that pass left of the boxes they pass. */
  twoWayLeft: Set<ClassRelationship>
  /** Lines from the ends of a two-way line to the crowded levels it passes. */
  follow: Set<ClassRelationship>
  /** Lines that run on ports of their own: fork and pair lines. */
  own: Set<ClassRelationship>
  /** Boxes all of whose lines lie on one side: they only have lines to lower boxes, or only to upper ones. */
  oneSided: Set<string>
  anchorRooms: AnchorRooms
  /** Lines that have ports at all: all lines to a lower level and the upward lines of a pair or a two-way skip pair. */
  ported: ClassRelationship[]
}

/** What the layout plans ports for: the diagram, and the skip lines that must not take a port left of their target's trunk (see computeClassLayout). */
export interface PlannedDiagram extends ClassDiagram {
  noLeftSkip?: ReadonlySet<ClassRelationship>
  /** Fixed rooms of anchored ports, from the first drawing of the layout (see two-way-columns.ts). */
  anchorRooms?: AnchorRooms
}

/** A line that enters or leaves the target of `rel` as part of a two-way skip pair: its ports are anchored, so no skip port goes left of them. */
const touchesTwoWay = (rel: ClassRelationship, twoWay: Map<ClassRelationship, string[]>) => [...twoWay.keys()].some(line => line.to === rel.to || line.from === rel.to)

function oneSidedBoxes(diagram: ClassDiagram, levelOf: Map<string, number>): Set<string> {
  const sides = (id: string) => new Set(diagram.relationships.filter(rel => rel.from === id || rel.to === id).map(rel => Math.sign(levelOf.get(otherEnd(rel, id))! - levelOf.get(id)!)))
  return new Set(diagram.classes.map(cls => cls.id).filter(id => sides(id).size === 1 && !sides(id).has(0)))
}

function lineSets(diagram: PlannedDiagram, levelOf: Map<string, number>, boxReach?: BoxReach): LineSets {
  const pair = findPairLines(diagram, levelOf)
  // A line that detours round its child on an own port, beside a labeled line, takes no part in the trunk of its target, so it does not make that line a fork line.
  const detouring = findDetouringSkipLines(diagram, levelOf, pair)
  const twoWay = findTwoWaySkipLines(diagram, levelOf)
  // A left skip line cannot also go right (no room beside the source), so this set is final.
  const left = new Map([...findLeftSkipLines(diagram, levelOf, pair)].filter(([rel]) => !touchesTwoWay(rel, twoWay) && !diagram.noLeftSkip?.has(rel)))
  const fork = findForkLines(diagram, levelOf, new Map([...detouring, ...left]))
  const own = new Set([...fork, ...pair])
  // The detouring lines stay skip lines, whatever the fork lines make of the other rules: they left the trunk.
  const right = new Map([...detouring, ...findSkipLines(diagram, levelOf, own)])
  const skip = new Map([...right, ...left, ...twoWay])
  return {
    pair,
    fork,
    skip,
    skipLeft: new Set(left.keys()),
    twoWay,
    twoWayLeft: boxReach === undefined ? new Set() : findLeftTwoWayLines(diagram, levelOf, twoWay, boxReach),
    follow: findFollowLines(diagram, levelOf, twoWay),
    own,
    oneSided: oneSidedBoxes(diagram, levelOf),
    anchorRooms: diagram.anchorRooms ?? new Map(),
    ported: diagram.relationships.filter(rel => isDown(rel, levelOf) || pair.has(rel) || twoWay.has(rel)),
  }
}

/**
 * Labeled lines to the next level that share a piece with other lines at the
 * source and at the target. A label next to a lone piece needs no own line.
 */
function findForkLines(diagram: ClassDiagram, levelOf: Map<string, number>, skipping: Map<ClassRelationship, string[]>): Set<ClassRelationship> {
  const down = downLines(diagram, levelOf)
  const onTrunk = (other: ClassRelationship, side: Side) => side === 'out' || !skipping.has(other)
  const sharing = (rel: ClassRelationship, side: Side) => down.filter(other => onTrunk(other, side) && boxAt(other, side, levelOf) === boxAt(rel, side, levelOf)).length > 1
  const isOwn = (rel: ClassRelationship) =>
    rel.label !== undefined && levelOf.get(rel.to)! - levelOf.get(rel.from)! === 1 && sharing(rel, 'out') && sharing(rel, 'in')
  return new Set(down.filter(isOwn))
}

/** Lines that run on an own port at their target after skipping levels (not those of a two-way pair). */
export function skipLines(diagram: ClassDiagram, levelOf: Map<string, number>): Set<ClassRelationship> {
  const { skip, twoWay } = lineSets(diagram, levelOf)
  return new Set([...skip.keys()].filter(rel => !twoWay.has(rel)))
}

/**
 * Per box: columns right of its centre column that its right neighbour on the
 * level keeps clear for the skip lines beside it. Applies to the source of a
 * skip line and to the boxes it passes that feed its target.
 */
export function skipLineReach(diagram: ClassDiagram, levelOf: Map<string, number>, boxReach: BoxReach): Map<string, number> {
  const { skip, skipLeft, twoWay } = lineSets(diagram, levelOf)
  const reach = new Map<string, number>()
  for (const [rel, passed] of [...skip].filter(([line]) => !twoWay.has(line) && !skipLeft.has(line))) {
    const feeding = diagram.relationships.filter(other => other.to === rel.to && !skip.has(other))
    const feeders = feeding.map(other => other.from).filter(id => passed.includes(id))
    for (const id of [rel.from, ...feeders]) {
      const clearOfOthers = Math.max(0, ...passed.filter(other => other !== id).map(other => boxReach.get(other)!.right))
      reach.set(id, Math.max(reach.get(id) ?? 0, skipRoom(feeding, passed, boxReach) + clearOfOthers))
    }
  }
  return reach
}

/** Columns a box takes right of its centre column (loops included), and its width. */
export interface BoxExtent {
  right: number
  width: number
}

/** The extent of each box (see boxReaches in layout.ts). */
export type BoxReach = Map<string, BoxExtent>

/**
 * Columns a skip port keeps from the ports beside it: right of the label of
 * their lines (padded, one column free) and clear of the boxes they pass.
 */
function skipRoom(others: ClassRelationship[], passed: string[], boxReach: BoxReach): number {
  const labelRoom = (rel: ClassRelationship) => (rel.label === undefined ? 0 : labelWidth(rel) + 4)
  const boxRoom = (id: string) => boxReach.get(id)!.right + 1
  return Math.max(MIN_PORT_GAP, ...others.map(labelRoom), ...passed.map(boxRoom))
}

/** Columns a left skip port keeps from the trunk: clear of the boxes it passes and of the labels centred on the trunk lines. */
function leftSkipRoom(others: ClassRelationship[], passed: string[], boxReach: BoxReach): number {
  const labelRoom = (rel: ClassRelationship) => (rel.label === undefined ? 0 : Math.floor((labelWidth(rel) + 2) / 2) + 1)
  return Math.max(skipRoom([], passed, boxReach), ...others.map(labelRoom))
}

/** Columns a left two-way port keeps from the trunk: clear of the boxes it passes, which it keeps left of, and of the labels centred on the trunk lines. */
function leftTwoWayRoom(others: ClassRelationship[], passed: string[], boxReach: BoxReach): number {
  const labelRoom = (rel: ClassRelationship) => (rel.label === undefined ? 0 : Math.floor((labelWidth(rel) + 2) / 2) + 1)
  return Math.max(MIN_PORT_GAP, ...passed.map(id => leftClearance(boxReach.get(id)!.width)), ...others.map(labelRoom))
}

/**
 * Columns each skip port keeps from the port before it. The first one clears
 * the boxes it passes and the lines beside it; a later one of a two-way pair
 * stands right of the label of the line before it; any other later one clears
 * a passed box that stands right of the port before it (see skipLineReach).
 */
function skipRooms(skipping: ClassRelationship[], others: ClassRelationship[], passed: string[], boxReach: BoxReach, twoWay: LineSets['twoWay']): Map<ClassRelationship, number> {
  const first = skipRoom(others, passed, boxReach)
  const pastBoxRight = Math.max(first, ...passed.map(id => 2 * boxReach.get(id)!.right + SKIP_BOX_CLEARANCE))
  const room = (rel: ClassRelationship, i: number) => (i === 0 ? first : twoWay.has(rel) ? labelWidth(skipping[i - 1]!) + LABEL_GAP : pastBoxRight)
  return new Map(skipping.map((rel, i) => [rel, room(rel, i)]))
}

/** Lines of two-way pairs over fewer levels first, so the inner pair lies nearer the box and the outer one runs past it. */
function innerFirst(rels: ClassRelationship[], twoWay: LineSets['twoWay'], levelOf: Map<string, number>): ClassRelationship[] {
  const length = (rel: ClassRelationship) => (twoWay.has(rel) ? Math.abs(levelOf.get(rel.from)! - levelOf.get(rel.to)!) : 0)
  return [...rels].sort((a, b) => length(a) - length(b))
}

/** The ports of every box side that has an own line or a skip line, own lines first. */
function boxSidesWithOwnLines(levelOf: Map<string, number>, { pair, own, skip, skipLeft, twoWay, twoWayLeft, follow, ported, oneSided, anchorRooms }: LineSets, boxReach: BoxReach): BoxSide[] {
  const found = new Map<string, BoxSide>()
  const passed = new Set([...twoWay.values()].flat())
  for (const side of SIDES) {
    const follows = (rel: ClassRelationship) => follow.has(rel) && !passed.has(boxAt(rel, side, levelOf))
    const hasPort = (rel: ClassRelationship) => own.has(rel) || twoWay.has(rel) || follows(rel) || (side === 'in' && skip.has(rel))
    for (const rel of ported.filter(hasPort)) {
      const box = boxAt(rel, side, levelOf)
      if (found.has(`${box}|${side}`)) continue
      const onBox = ported.filter(other => boxAt(other, side, levelOf) === box)
      const trunk = onBox.filter(other => !hasPort(other))
      const skipping = innerFirst(onBox.filter(other => skip.has(other) && hasPort(other) && !own.has(other)), twoWay, levelOf)
      const isLeft = (rel: ClassRelationship) => skipLeft.has(rel) || twoWayLeft.has(rel)
      const rightSkipping = skipping.filter(other => !isLeft(other))
      const rooms = skipRooms(rightSkipping, onBox.filter(other => !skip.has(other)), rightSkipping.flatMap(other => skip.get(other)!), boxReach, twoWay)
      for (const other of skipping.filter(isLeft)) rooms.set(other, (twoWayLeft.has(other) ? leftTwoWayRoom : leftSkipRoom)(onBox.filter(line => !skip.has(line)), skip.get(other)!, boxReach))
      const ports: Port[] = innerFirst(onBox.filter(hasPort), twoWay, levelOf).map(other => ({
        rels: [other],
        own: own.has(other) || (skip.has(other) && !twoWay.has(other)),
        pair: pair.has(other),
        skip: !own.has(other) && !follows(other),
        left: isLeft(other),
        anchored: twoWay.has(other),
        follow: follows(other),
        room: anchorRooms.get(other)?.get(box) ?? rooms.get(other) ?? 0,
        fixed: anchorRooms.get(other)?.has(box) ?? false,
        followWidth: follows(other) ? boxReach.get(otherEnd(other, box))!.width : 0,
      }))
      if (trunk.length > 0) ports.push({ rels: trunk, own: false, pair: false, skip: false, left: false, anchored: false, follow: false, followWidth: 0, room: 0, fixed: false })
      found.set(`${box}|${side}`, { box, side, ports, oneSided: oneSided.has(box) })
    }
  }
  const sides = [...found.values()]
  alignAnchoredPorts(sides)
  return sides
}

/** Columns each port of a box side lies right of its centre column, in the order given. */
function offsetsFromCenter(boxSide: BoxSide, ordered: Port[]): number[] {
  if (!ordered.some(port => port.follow)) {
    const { offsets, middle } = portOffsets(boxSide, ordered)
    return offsets.map(offset => offset - middle)
  }
  let right = followExtent(ordered).rightOfCenter
  return ordered.map(port => (port.anchored ? (right += Math.max(MIN_PORT_GAP, port.room)) : 0))
}

/** Columns a port lies from the centre column on its side of it: right of it, or left of it for a left port. */
const reachOf = (port: Port, offset: number) => (port.left ? -offset : offset)

/** Columns each anchored port lies from the centre column of its box side, by line. */
function anchoredOffsets(sides: BoxSide[]): Map<ClassRelationship, number[]> {
  const offsets = new Map<ClassRelationship, number[]>()
  for (const boxSide of sides) {
    const ordered = skipOutside(boxSide.ports)
    offsetsFromCenter(boxSide, ordered).forEach((offset, i) => {
      const rel = ordered[i]!.rels[0]!
      if (ordered[i]!.anchored) offsets.set(rel, [...(offsets.get(rel) ?? []), reachOf(ordered[i]!, offset)])
    })
  }
  return offsets
}

/** The first anchored port that lies nearer its box's centre than the other end of its line, with the columns it lacks. */
function findShortAnchoredPort(sides: BoxSide[]): { port: Port; lack: number } | undefined {
  const farthest = new Map([...anchoredOffsets(sides)].map(([rel, offsets]) => [rel, Math.max(...offsets)]))
  for (const boxSide of sides) {
    const ordered = skipOutside(boxSide.ports)
    const offsets = offsetsFromCenter(boxSide, ordered)
    for (const [i, port] of ordered.entries()) {
      const lack = port.anchored && !port.fixed ? farthest.get(port.rels[0]!)! - reachOf(port, offsets[i]!) : 0
      if (lack > 0) return { port, lack }
    }
  }
  return undefined
}

/**
 * The two ends of an anchored line must lie on the same column, but a box side
 * with a pair of lines puts its anchored ports further right of the centre than
 * a side without one. The nearer end takes more room to match the farther one.
 * One port at a time: its room moves the ports after it.
 */
function alignAnchoredPorts(sides: BoxSide[]): void {
  for (let pass = 0; pass < MAX_ALIGN_PASSES; pass++) {
    const short = findShortAnchoredPort(sides)
    if (short === undefined) return
    short.port.room += short.lack
  }
}

/** Columns from this port to the next one: room for the line, its cardinality or its label. */
function portGap(port: Port, side: Side, box: string): number {
  const cardinalityRoom = Math.max(0, ...port.rels.map(rel => (cardinalityAt(rel, box)?.length ?? -3) + 3))
  const labelRoom = port.own && (side === 'out' || port.pair) && port.rels[0]!.label !== undefined ? labelWidth(port.rels[0]!) + 1 : 0
  return Math.max(MIN_PORT_GAP, cardinalityRoom, labelRoom)
}

/** Columns a pair label reaches right of its line (the line column is its first). */
const labelReach = (port: Port) => (port.pair ? Math.max(0, labelWidth(port.rels[0]!) - 1) : 0)

/** Where the group of pair ports lies: columns left and right of its centre, labels included. */
function pairGroup(ports: Port[], side: Side, box: string): { left: number; right: number; lastOffset: number; lastGap: number } {
  const gaps = ports.filter(port => port.pair).map(port => portGap(port, side, box))
  const lastOffset = sum(gaps.slice(0, -1))
  const extent = lastOffset + labelReach(ports.filter(port => port.pair).at(-1)!)
  return { left: Math.floor(extent / 2), right: extent - Math.floor(extent / 2), lastOffset, lastGap: gaps.at(-1)! }
}

/**
 * Symmetric span around the centre that holds a pair and any other ports. Which
 * side the other ports lie on follows from the placed boxes, which are sized
 * from this span, so the worst case counts: all of them on one side.
 */
function pairSpanBound({ ports, side, box }: BoxSide): number {
  const { left, right, lastOffset, lastGap } = pairGroup(ports, side, box)
  const sides = ports.filter(port => !port.pair && !port.skip).map(port => Math.max(portGap(port, side, box), port.room))
  const leftTwoWay = ports.filter(port => port.left && port.anchored)
  const skips = ports.filter(port => port.skip && !leftTwoWay.includes(port)).map(port => port.room)
  const leftOfPair = sum(leftTwoWay.map(port => port.room))
  if (sides.length + skips.length === 0) return leftOfPair === 0 ? left + right : 2 * Math.max(left + leftOfPair, right)
  const lastPair = lastOffset - left
  const rightOfSides = sides.length === 0 ? lastPair : lastPair + lastGap + sum(sides) - Math.min(...sides)
  // Skip ports stand right of all others, each its room from the port before.
  const reachSkips = skips.length === 0 ? 0 : rightOfSides + Math.max(sides.length === 0 ? lastGap : 0, skips[0]!) + sum(skips.slice(1))
  return 2 * Math.max(left + leftOfPair + sum(sides), right, rightOfSides, reachSkips)
}

/** Symmetric span around the centre column that holds the ports right of an anchored trunk: they are as far right as the box must reach left. */
function anchoredSpan(boxSide: BoxSide): number {
  const ordered = skipOutside(boxSide.ports)
  const { offsets, middle } = portOffsets(boxSide, ordered)
  return isOffCenter(boxSide) ? offsets[offsets.length - 1]! + OFF_CENTER_MARGIN : 2 * Math.max(offsets[offsets.length - 1]! - middle, ordered.some(port => port.left) ? middle : 0)
}

/**
 * A box whose lines all lie on this side, with anchored ports of fixed room,
 * is no wider than its ports: it stands where they are instead of centring
 * them (see trunkShifts and followAnchors).
 */
const isOffCenter = ({ oneSided, ports }: BoxSide) => oneSided && ports.some(port => port.fixed)

/** Columns between the anchored ports and the last follow port: the first keeps its room, later ones the room of the line before. */
const anchoredReach = (ports: Port[]) => sum(ports.filter(port => port.anchored).map(port => Math.max(MIN_PORT_GAP, port.room)))

/**
 * Symmetric span around the centre column that holds the follow ports and the
 * anchored ports right of them. The boxes they follow stand side by side as
 * one block centred on the box (see placeBlock in layout.ts), so the outer
 * port columns are the centres of the outer boxes. The order of the boxes is
 * not known here: the outer ones are taken as the narrowest.
 */
function followSpan(boxSide: BoxSide): number {
  const { rightOfCenter, leftOfCenter } = followExtent(boxSide.ports)
  if (isOffCenter(boxSide)) return rightOfCenter + leftOfCenter + anchoredReach(boxSide.ports) + OFF_CENTER_MARGIN
  return 2 * Math.max(rightOfCenter + anchoredReach(boxSide.ports), leftOfCenter)
}

/** Columns the outer follow ports lie right and left of the centre column. */
function followExtent(ports: Port[]): { rightOfCenter: number; leftOfCenter: number } {
  const widths = ports.filter(port => port.follow).map(port => port.followWidth)
  const block = sum(widths) + (widths.length - 1) * H_GAP
  const [narrow] = [...widths].sort((a, b) => a - b)
  return { rightOfCenter: Math.ceil(block / 2) - Math.ceil(narrow! / 2), leftOfCenter: Math.floor(block / 2) - Math.floor(narrow! / 2) }
}

/**
 * Columns between the first and the last port. Leaving ports have a fixed
 * order (see orderOut), so the last one needs no room for a label. Entering
 * ports are ordered by the placed boxes later, so this is an upper bound.
 */
function spanBound(boxSide: BoxSide): number {
  const { ports, side, box } = boxSide
  if (ports.some(port => port.follow)) return followSpan(boxSide)
  if (ports.some(port => port.pair)) return pairSpanBound(boxSide)
  if (ports.some(port => port.anchored)) return anchoredSpan(boxSide)
  if (ports.some(port => port.skip)) {
    const gaps = ports.filter(port => !port.skip).map(port => portGap(port, side, box))
    const leftSpan = sum(ports.filter(port => port.left).map(port => port.room))
    const [firstRoom, ...laterRooms] = ports.filter(port => port.skip && !port.left).map(port => port.room)
    const trunkSpan = leftSpan + (gaps.length === 0 ? 0 : sum(gaps) - Math.min(...gaps))
    return firstRoom === undefined ? trunkSpan : trunkSpan + Math.max(...gaps, firstRoom) + sum(laterRooms)
  }
  if (side === 'out') return sum(orderOut(ports).slice(0, -1).map(port => portGap(port, side, box)))
  const gaps = ports.map(port => portGap(port, side, box))
  return sum(gaps) - Math.min(...gaps)
}

/** Skip ports stand outside the other ports in the order `arrange` gives them: right of them, or left of them (`left`). */
const skipOutside = (ports: Port[], arrange: (others: Port[]) => Port[] = others => others) =>
  [...ports.filter(port => port.left), ...arrange(ports.filter(port => !port.skip)), ...ports.filter(port => port.skip && !port.left)]

/** Leaving ports: the trunk first, then the own lines in source order, so each label runs to the right. */
function orderOut(ports: Port[]): Port[] {
  return [...ports.filter(port => !port.own), ...ports.filter(port => port.own)]
}

/** Per box: columns between its outermost ports (upper bound), for the boxes that have own lines. */
export function portSpans(diagram: ClassDiagram, levelOf: Map<string, number>, boxReach: BoxReach): Map<string, number> {
  const spans = new Map<string, number>()
  for (const boxSide of boxSidesWithOwnLines(levelOf, lineSets(diagram, levelOf, boxReach), boxReach)) {
    spans.set(boxSide.box, Math.max(spans.get(boxSide.box) ?? 0, spanBound(boxSide)))
  }
  return spans
}

/** Smallest width from `base` on whose inner columns hold ports `span` columns apart, centred. */
export function widthForSpan(base: number, span: number): number {
  let width = base
  while (Math.floor(width / 2) - Math.floor(span / 2) < 1 || Math.floor(width / 2) + Math.ceil(span / 2) > width - 2) width++
  return width
}

/** Per box: columns right of its centre line that the labels of its own lines reach. Pair labels stand inside the box. */
export function ownLabelReach(diagram: ClassDiagram, levelOf: Map<string, number>, boxReach: BoxReach): Map<string, number> {
  const spans = portSpans(diagram, levelOf, boxReach)
  const reach = new Map<string, number>()
  for (const rel of lineSets(diagram, levelOf).fork) {
    reach.set(rel.from, Math.max(reach.get(rel.from) ?? 0, Math.ceil(spans.get(rel.from)! / 2) + labelWidth(rel)))
  }
  return reach
}

function ownLinesPerGap(diagram: ClassDiagram, levelOf: Map<string, number>, own: Set<ClassRelationship>): Map<number, ClassRelationship[]> {
  const perGap = new Map<number, ClassRelationship[]>()
  for (const rel of diagram.relationships.filter(r => own.has(r))) {
    const gap = gapOf(rel, levelOf)
    perGap.set(gap, [...(perGap.get(gap) ?? []), rel])
  }
  return perGap
}

/** True if a line from a lower level to a higher one, other than an own line, runs through the gap. */
function crossedUpwards(diagram: ClassDiagram, levelOf: Map<string, number>, own: Set<ClassRelationship>, gap: number): boolean {
  return diagram.relationships.some(rel => !own.has(rel) && levelOf.get(rel.to)! <= gap && levelOf.get(rel.from)! > gap)
}

/**
 * Extra rows per gap (indexed by the level above) for own lines: a label with
 * a line row on each side, one own row per own line, the bend row and the
 * marker row. A gap whose own lines all run straight needs the label and its
 * line rows only. `baseGap` is the number of rows a gap has anyway.
 */
export function ownGapExtras(diagram: ClassDiagram, levelOf: Map<string, number>, baseGap: number, ports: Ports): Map<number, number> {
  const extra = new Map<number, number>()
  for (const [gap, rels] of ownLinesPerGap(diagram, levelOf, new Set(ports.own.keys()))) {
    const textRows = Math.max(...rels.map(rel => labelLines(rel).length))
    if (!ports.ownGaps.has(gap)) {
      extra.set(gap, textRows + LABEL_FRAME_ROWS - baseGap)
      continue
    }
    const spare = ports.spareGaps.has(gap) ? 1 : 0
    extra.set(gap, textRows + LABEL_FRAME_ROWS + rels.length + 2 + spare - baseGap)
  }
  return extra
}

/**
 * Left to right by where the other end of the line is, so lines to the left leave on the left.
 * Leaving ports without a pair keep their fixed order. A pair stays together:
 * other ports lie left or right of it, on the side of their other end.
 */
function orderByOtherEnd(boxSide: BoxSide, centers: Map<string, number>): Port[] {
  const { ports, side, box } = boxSide
  if (ports.some(port => port.skip)) return skipOutside(ports, others => orderByOtherEnd({ ...boxSide, ports: others }, centers))
  const hasPair = ports.some(port => port.pair)
  if (side === 'out' && !hasPair) return orderOut(ports)
  const meanCenter = (port: Port) => sum(port.rels.map(rel => centers.get(otherEnd(rel, box))!)) / port.rels.length
  const sorted = ports.map((port, index) => ({ port, index, at: meanCenter(port) }))
    .sort((a, b) => a.at - b.at || a.index - b.index)
    .map(item => item.port)
  if (!hasPair) return sorted
  const others = sorted.filter(port => !port.pair)
  const isLeft = (port: Port) => meanCenter(port) < centers.get(box)!
  return [...others.filter(isLeft), ...ports.filter(port => port.pair), ...others.filter(port => !isLeft(port))]
}

/** Offset of the trunk, the last port before the skip ports, from the first port. Without a trunk, it lies one room left of the first port. */
function anchoredMiddle(ports: Port[], offsets: number[]): number {
  const trunks = ports.filter(port => !port.skip).length
  const lefts = ports.filter(port => port.left).length
  if (trunks > 0) return offsets[lefts + trunks - 1]!
  return ports[0]!.left ? offsets[0]! + ports[0]!.room : offsets[0]! - ports[0]!.room
}

/** Columns between two left two-way ports: the label of the right one stands whole between them, left of its own line, with a blank column on each side. */
function leftLabelRoom(port: Port, next: Port | undefined): number {
  const isLeftTwoWay = (p: Port | undefined): p is Port => p !== undefined && p.left && p.anchored
  return isLeftTwoWay(port) && isLeftTwoWay(next) && next.rels[0]!.label !== undefined ? labelWidth(next.rels[0]!) + LABEL_GAP + 1 : 0
}

/** Offset of each ordered port from the first one, and the offset of the box's centre column. A pair of lines is centred, other ports lie beside it. */
function portOffsets(boxSide: BoxSide, ports: Port[]): { offsets: number[]; middle: number } {
  const { box, side } = boxSide
  const offsets: number[] = []
  let offset = 0
  ports.forEach((port, i) => {
    offsets.push(offset)
    offset += Math.max(portGap(port, side, box), ports[i + 1]?.room ?? 0, port.left ? port.room : 0, leftLabelRoom(port, ports[i + 1]))
  })
  const first = ports.findIndex(port => port.pair)
  if (first < 0 && ports.some(port => port.anchored)) return { offsets, middle: isOffCenter(boxSide) ? Math.floor(offsets[offsets.length - 1]! / 2) : anchoredMiddle(ports, offsets) }
  const middle = first < 0 ? Math.floor(offsets[offsets.length - 1]! / 2) : offsets[first]! + pairGroup(ports, side, box).left
  return { offsets, middle }
}

/** Columns of ordered ports, centred on the box's centre column. */
function portColumns(boxSide: BoxSide, ports: Port[], center: number): number[] {
  const { offsets, middle } = portOffsets(boxSide, ports)
  return offsets.map(at => center + at - middle)
}

/**
 * Per box with skip ports: columns its other ports lie left of its centre
 * column. The box is placed that far right, so those lines stay straight.
 */
export function trunkShifts(diagram: ClassDiagram, levelOf: Map<string, number>, boxReach: BoxReach): Map<string, number> {
  const shifts = new Map<string, number>()
  for (const boxSide of boxSidesWithOwnLines(levelOf, lineSets(diagram, levelOf, boxReach), boxReach)) {
    const ports = skipOutside(boxSide.ports)
    if (boxSide.side === 'out' || !ports.some(port => port.skip) || ports.some(port => port.anchored || port.pair)) continue
    const { offsets, middle } = portOffsets(boxSide, ports)
    const others = offsets.filter((_, i) => !ports[i]!.skip)
    if (others.length === 0) continue
    const shift = middle - Math.round(sum(others) / others.length)
    shifts.set(boxSide.box, ports.some(port => port.left) ? shift : Math.max(0, shift))
  }
  return shifts
}

/** Columns the boxes an upper box follows stand left of its centre: its ports, from the first follow port to the last anchored one, are centred on it. */
function followShift(ports: Port[]): number {
  const { rightOfCenter, leftOfCenter } = followExtent(ports)
  return Math.floor((rightOfCenter + leftOfCenter + anchoredReach(ports)) / 2) - leftOfCenter
}

/**
 * Per box that stands off the centre of its anchored ports: columns the line
 * of its trunk (or of the boxes it follows, below it) lies left of its centre
 * column. The box is placed that far right of the box its trunk line leads to.
 */
export function anchoredTrunkShifts(diagram: ClassDiagram, levelOf: Map<string, number>, boxReach: BoxReach): Map<string, number> {
  const shifts = new Map<string, number>()
  for (const boxSide of boxSidesWithOwnLines(levelOf, lineSets(diagram, levelOf, boxReach), boxReach)) {
    const ports = skipOutside(boxSide.ports)
    if (!isOffCenter(boxSide)) continue
    if (ports.some(port => port.follow)) {
      if (boxSide.side === 'out') shifts.set(boxSide.box, followShift(ports))
      continue
    }
    const { offsets, middle } = portOffsets(boxSide, ports)
    shifts.set(boxSide.box, middle - offsets[0]!)
  }
  return shifts
}

/** A box with follow ports and anchored ports of fixed room: the boxes it follows, and the columns from its first to its last port beyond them. */
export interface FollowAnchor {
  followed: string[]
  reach: number
}

/** The lower boxes that stand off the centre of such ports (see isOffCenter): they stand left-aligned at the first box they follow. Upper boxes have the boxes they follow placed under them (see anchoredTrunkShifts). */
export function followAnchors(diagram: ClassDiagram, levelOf: Map<string, number>, boxReach: BoxReach): Map<string, FollowAnchor> {
  const anchors = new Map<string, FollowAnchor>()
  for (const boxSide of boxSidesWithOwnLines(levelOf, lineSets(diagram, levelOf, boxReach), boxReach)) {
    if (!isOffCenter(boxSide) || boxSide.side !== 'in' || !boxSide.ports.some(port => port.follow)) continue
    const followed = boxSide.ports.filter(port => port.follow).map(port => otherEnd(port.rels[0]!, boxSide.box))
    anchors.set(boxSide.box, { followed, reach: anchoredReach(boxSide.ports) })
  }
  return anchors
}

/** Columns of a box side with follow ports: each one at the centre of the box it follows, the anchored ports right of them. */
function followColumns({ box }: BoxSide, ports: Port[], centers: Map<string, number>): number[] {
  const at = (port: Port) => (port.follow ? centers.get(otherEnd(port.rels[0]!, box))! : centers.get(box)!)
  let right = Math.max(...ports.filter(port => !port.anchored).map(at))
  return ports.map(port => (port.anchored ? (right += Math.max(MIN_PORT_GAP, port.room)) : at(port)))
}

/** Port columns of an own line at the upper and at the lower box. */
type Columns = (rel: ClassRelationship) => { top: number; bottom: number }

/** True if the two own lines cross when `upper` runs in the row above `lower`. */
function cross(upper: ClassRelationship, lower: ClassRelationship, columns: Columns): boolean {
  const within = (x: number, a: ClassRelationship) => x > Math.min(columns(a).top, columns(a).bottom) && x < Math.max(columns(a).top, columns(a).bottom)
  return within(columns(lower).top, upper) || within(columns(upper).bottom, lower)
}

function crossings(order: ClassRelationship[], columns: Columns): number {
  let count = 0
  order.forEach((upper, i) => order.slice(i + 1).forEach(lower => { if (cross(upper, lower, columns)) count++ }))
  return count
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items]
  return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map(rest => [item, ...rest]))
}

/** The own lines of a gap from the top row down, in the order with the fewest crossings (source order breaks ties). */
function orderOwnRows(rels: ClassRelationship[], columns: Columns): ClassRelationship[] {
  if (rels.length > 5) return rels
  return permutations(rels).reduce((best, order) => (crossings(order, columns) < crossings(best, columns) ? order : best))
}

/** Top and bottom column of a line, from the planned ports. */
const columnsOf = (ports: Ports, levelOf: Map<string, number>): Columns => rel => {
  const [from, to] = [ports.fromX.get(rel)!, ports.toX.get(rel)!]
  return isDown(rel, levelOf) ? { top: from, bottom: to } : { top: to, bottom: from }
}

/** Give the own lines of a gap rows of their own: the gap holds a sideways piece. */
function planBentGap(diagram: ClassDiagram, levelOf: Map<string, number>, planned: Ports, own: Set<ClassRelationship>, gap: number, rels: ClassRelationship[]): void {
  planned.ownGaps.add(gap)
  if (crossedUpwards(diagram, levelOf, own, gap)) planned.spareGaps.add(gap)
  orderOwnRows(rels, columnsOf(planned, levelOf)).forEach((rel, slot) => planned.own.set(rel, { slot, count: rels.length }))
}

/** After boxes moved apart from their lines' ports: lines planned straight that now bend get rows of their own. */
export function replanBentLines(diagram: ClassDiagram, levelOf: Map<string, number>, ports: Ports): void {
  const own = new Set(ports.own.keys())
  const columns = columnsOf(ports, levelOf)
  for (const [gap, rels] of ownLinesPerGap(diagram, levelOf, own)) {
    if (!ports.ownGaps.has(gap) && rels.some(rel => columns(rel).top !== columns(rel).bottom)) planBentGap(diagram, levelOf, ports, own, gap, rels)
  }
}

/** Plan the port columns of all lines from the placed boxes (`centers`: centre column per box). */
export function assignPorts(diagram: ClassDiagram, levelOf: Map<string, number>, centers: Map<string, number>, boxReach: BoxReach): Ports {
  const sets = lineSets(diagram, levelOf, boxReach)
  const planned: Ports = { fromX: new Map(), toX: new Map(), own: new Map(), skip: new Set(sets.skip.keys()), skipLeft: sets.skipLeft, twoWay: new Set(sets.twoWay.keys()), twoWayLeft: sets.twoWayLeft, follow: sets.follow, sideReturn: new Map(), sideRight: new Map(), sideDocked: new Set(), sideEntry: new Map(), sideBelow: new Set(), ownGaps: new Set(), spareGaps: new Set() }
  for (const boxSide of boxSidesWithOwnLines(levelOf, sets, boxReach)) {
    const ordered = orderByOtherEnd(boxSide, centers)
    const columns = ordered.some(port => port.follow) ? followColumns(boxSide, ordered, centers) : portColumns(boxSide, ordered, centers.get(boxSide.box)!)
    ordered.forEach((port, i) => port.rels.forEach(rel => (rel.from === boxSide.box ? planned.fromX : planned.toX).set(rel, columns[i]!)))
  }
  const { pair } = sets
  const columns = columnsOf(planned, levelOf)
  for (const [gap, rels] of ownLinesPerGap(diagram, levelOf, sets.own)) {
    if (rels.every(rel => pair.has(rel) && columns(rel).top === columns(rel).bottom)) rels.forEach(rel => planned.own.set(rel, { slot: 0, count: 0 }))
    else planBentGap(diagram, levelOf, planned, new Set(sets.own), gap, rels)
  }
  return planned
}
