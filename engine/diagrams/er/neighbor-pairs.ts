// ============================================================================
// ER diagrams — several relationships between the same two neighbors
//
// Each of them gets a line of its own between the two boxes: the lines lie
// one below the other in the order of the diagram, each with room for its
// label directly below it. The boxes grow by blank rows where they are too
// low. The row of every line is planned once here; drawing only reads it.
// ============================================================================

import type { ErRelationship } from './types.js'
import { splitLines } from '../../core/multiline-draw.js'
import { boxSize, wallRows } from './boxes.js'
import type { PlacedEntity } from './layout.js'
import { firstInteriorRow } from './self-loops.js'

/**
 * Row of each line, counted from the top of the left box, for every
 * relationship that shares its two neighbor boxes with another one. All boxes
 * of a row share their top edge (placeRowsVertically), so the same row also
 * counts from the top of the right box.
 */
export type PairRows = Map<ErRelationship, number>

/** Plan the lines of all neighbor pairs with several relationships and grow their boxes. */
export function planPairRows(neighborRels: ErRelationship[], placed: Map<string, PlacedEntity>): PairRows {
  const rows: PairRows = new Map()
  for (const rels of groupByPair(neighborRels)) {
    const [left, right] = leftAndRight(placed, rels[0]!)
    if (rels.length >= 2) planPair(rels, left, right, rows)
    else planTallLabel(rels[0]!, left, right, rows)
  }
  return rows
}

/** Relationships grouped by the unordered pair of their entities, in diagram order. */
function groupByPair(rels: ErRelationship[]): ErRelationship[][] {
  const groups = new Map<string, ErRelationship[]>()
  for (const rel of rels) {
    const key = [rel.entity1, rel.entity2].sort().join('\0')
    groups.set(key, [...(groups.get(key) ?? []), rel])
  }
  return [...groups.values()]
}

function leftAndRight(placed: Map<string, PlacedEntity>, rel: ErRelationship): [PlacedEntity, PlacedEntity] {
  const a = placed.get(rel.entity1)!
  const b = placed.get(rel.entity2)!
  return a.x < b.x ? [a, b] : [b, a]
}

/** Top to bottom: the first row both boxes have a wall in, a row for the label, the next line. */
function planPair(rels: ErRelationship[], left: PlacedEntity, right: PlacedEntity, rows: PairRows): void {
  let from = Math.max(firstInteriorRow(left), 1)
  for (const rel of rels) {
    const y = firstSharedWall(left, right, from)
    rows.set(rel, y)
    from = y + Math.max(splitLines(rel.label ?? '').length, 1) + 1
  }
  const last = rels[rels.length - 1]!
  for (const box of [left, right]) growBelow(box, heightForLabel(rows.get(last)!, last))
}

/** Height a box needs for a line in this row: the last label row may share the row of the bottom edge. */
function heightForLabel(lineRow: number, rel: ErRelationship): number {
  return lineRow + Math.max(splitLines(rel.label ?? '').length, 1) + 1
}

/**
 * A single line with a multi-line label would run the label below the boxes.
 * Then both boxes grow, and the line is fixed in the row it had before, so
 * the growth does not move it. Other single lines stay unplanned.
 */
function planTallLabel(rel: ErRelationship, left: PlacedEntity, right: PlacedEntity, rows: PairRows): void {
  const lineRow = middleLineRow(left, right, (box, y) => wallRows(box.sections).has(y))
  const height = heightForLabel(lineRow, rel)
  if (left.height >= height && right.height >= height) return
  rows.set(rel, lineRow)
  for (const box of [left, right]) growBelow(box, height)
}

/**
 * Row (from the top of the boxes) of the only line between two neighbors:
 * a row with a wall in both boxes, nearest to the middle of the left box.
 */
export function middleLineRow(
  left: PlacedEntity,
  right: PlacedEntity,
  isWall: (box: PlacedEntity, y: number) => boolean,
): number {
  const preferred = Math.floor(left.height / 2)
  const top = Math.max(firstInteriorRow(left), 1)
  const bottom = Math.min(left.height, right.height) - 2
  for (let d = 0; d <= bottom - top; d++) {
    const y = [preferred - d, preferred + d].find(y => y >= top && y <= bottom && isWall(left, y) && isWall(right, y))
    if (y !== undefined) return y
  }
  return Math.min(Math.max(preferred, top), Math.max(top, bottom))
}

/** First row from `from` on that is a wall in both boxes; below a box, rows will be wall once it grows. */
function firstSharedWall(a: PlacedEntity, b: PlacedEntity, from: number): number {
  const isWall = (box: PlacedEntity, y: number) => y >= box.height - 1 || wallRows(box.sections).has(y)
  let y = from
  while (!isWall(a, y) || !isWall(b, y)) y++
  return y
}

/** Add blank rows at the end of the last section until the box has this height. */
function growBelow(box: PlacedEntity, height: number): void {
  const extra = height - box.height
  if (extra <= 0) return
  const last = box.sections.length - 1
  box.sections = box.sections.map((section, i) => (i === last ? [...section, ...Array<string>(extra).fill('')] : section))
  box.height = boxSize(box.sections).height
}
