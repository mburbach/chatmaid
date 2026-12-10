// ============================================================================
// ER diagrams — attachment points
//
// Each box side spreads its relationships over attachment points, in the
// order from left to right that needs the fewest crossings.
// ============================================================================

import type { ErRelationship } from './types.js'
import { splitLines } from '../../core/multiline-draw.js'
import { type ErLayout, centerX, isJump, upperAndLower } from './layout.js'

export type BoxSide = 'top' | 'bottom'

export const sideKey = (id: string, side: BoxSide) => `${id}:${side}`
export const idOfSide = (key: string) => key.slice(0, key.lastIndexOf(':'))

/** Collect the relationships of each box side (key `<id>:<side>`), unsorted. */
function groupBySide(layout: ErLayout, routed: ErRelationship[]): Map<string, ErRelationship[]> {
  const sides = new Map<string, ErRelationship[]>()
  const addSide = (key: string, rel: ErRelationship) => {
    if (!sides.has(key)) sides.set(key, [])
    sides.get(key)!.push(rel)
  }
  for (const rel of routed) {
    const [upper, lower] = upperAndLower(layout, rel)
    addSide(sideKey(upper.entity.id, 'bottom'), rel)
    addSide(sideKey(lower.entity.id, 'top'), rel)
  }
  for (const rel of layout.jumps) {
    addSide(sideKey(rel.entity1, 'bottom'), rel)
    addSide(sideKey(rel.entity2, 'bottom'), rel)
  }
  return sides
}

/** Sort the relationships of one box side from left to right. */
function sortSide(layout: ErLayout, key: string, rels: ErRelationship[], detours: Map<ErRelationship, number>): void {
  const ownId = idOfSide(key)
  const ownX = centerX(layout.placed.get(ownId)!)
  const otherX = (rel: ErRelationship) =>
    detours.get(rel) ?? centerX(layout.placed.get(rel.entity1 === ownId ? rel.entity2 : rel.entity1)!)
  const order = (rel: ErRelationship): [number, number, number] => {
    if (!isJump(layout, rel)) return [1, otherX(rel), 0]
    const toRight = otherX(rel) > ownX
    return [toRight ? 2 : 0, -otherX(rel), toRight ? -layout.relIndex.get(rel)! : layout.relIndex.get(rel)!]
  }
  rels.sort((a, b) => {
    const [ga, ka, ta] = order(a)
    const [gb, kb, tb] = order(b)
    return ga - gb || ka - kb || ta - tb
  })
}

/**
 * Relationships per box side (key `<id>:<side>`), in their order from left
 * to right (no. 16, 21). On the bottom of a box, jumps to the left come
 * first, then the vertical relationships, then jumps to the right. The longer
 * jump lies further out, jumps with the same target in reverse diagram order.
 * That way jumps nest and vertical lines need not cross them. Vertical
 * relationships are sorted by the position of the other box (of its detour
 * column, if any).
 */
export function sortedSides(layout: ErLayout, routed: ErRelationship[], detours: Map<ErRelationship, number>) {
  const sides = groupBySide(layout, routed)
  for (const [key, rels] of sides) sortSide(layout, key, rels, detours)
  return sides
}

/** A space between a line and its label and one between the label and the next line. */
const LABEL_MARGIN = 3
/** Columns between two attachment points at least when they stand close together. */
const MIN_GAP = 2

/**
 * Columns from a line to the next one on the bottom of box `id`, so that its
 * label fits between them. A vertical line has its label beside it, a jump
 * beside its piece at the left box. 0 without label and at the right box of a
 * jump.
 */
export function labelRoom(layout: ErLayout, rel: ErRelationship, id: string): number {
  if (!rel.label) return 0
  if (isJump(layout, rel)) {
    const other = layout.placed.get(rel.entity1 === id ? rel.entity2 : rel.entity1)!
    if (layout.placed.get(id)!.x > other.x) return 0
  }
  return Math.max(...splitLines(rel.label).map(line => line.length)) + LABEL_MARGIN
}

/** Columns each attachment point of a box side needs up to the next one. */
export function roomsOfSide(layout: ErLayout, key: string, rels: ErRelationship[]): number[] {
  return rels.map(rel => (key.endsWith(':bottom') ? labelRoom(layout, rel, idOfSide(key)) : 0))
}

/**
 * Offsets from the left edge of a box of this width to the attachment points
 * of a side. They spread evenly over the box. If that leaves too little room
 * for a label (`rooms`), they stand as close as the rooms need, centered.
 */
export function attachmentOffsets(width: number, rooms: number[]): number[] {
  const n = rooms.length
  if (n === 1) return [Math.floor(width / 2)]
  const even = Array.from({ length: n }, (_, i) => Math.floor(((i + 1) * width) / (n + 1)))
  if (offsetsFit(even, rooms, width)) return even
  // Neighbors without label keep a column apart, so that stubs can move aside.
  const gaps = rooms.slice(0, -1).map(room => Math.max(MIN_GAP, room))
  const total = gaps.reduce((a, b) => a + b, 0)
  let x = Math.floor((width - 1 - total) / 2)
  return rooms.map((_, i) => (i === 0 ? x : (x += gaps[i - 1]!)))
}

/** True if the offsets lie inside the side walls and leave each label its room. */
export function offsetsFit(offsets: number[], rooms: number[], width: number): boolean {
  return offsets.every((x, i) => x >= 1 && x <= width - 2 && (i === offsets.length - 1 || offsets[i + 1]! - x >= rooms[i]!))
}

/** x of the attachment points of each box side. */
export function spreadAttachments(layout: ErLayout, sides: Map<string, ErRelationship[]>): Map<string, number[]> {
  const pos = new Map<string, number[]>()
  for (const [key, rels] of sides) {
    const p = layout.placed.get(idOfSide(key))!
    pos.set(key, attachmentOffsets(p.width, roomsOfSide(layout, key, rels)).map(offset => p.x + offset))
  }
  return pos
}
