// ============================================================================
// Class diagram two-way lines that run left of the boxes they pass
//
// A lone line back over single boxes (two-way-skip.ts) runs right of the
// trunk of its boxes, clear of the boxes it passes. Where a box it passes has
// loops on its right side (self relations), the way right is wider than the
// way left: the boxes at the ends of the line would have to be as wide as the
// loops. Then the line runs on a port left of the trunk instead, with its
// label left of it. The cost of both ways is worked out here from the boxes'
// sizes, the line goes left only where that is cheaper, so a tie stays right.
// ============================================================================

import { paddedLabelWidth } from './layout.js'
import type { BoxReach, Ports } from './ports.js'
import type { ClassDiagram, ClassRelationship } from './types.js'

/** Columns from the trunk of the ends to a line that runs left of a box this wide: its half, the box's border and a blank column. */
export const leftClearance = (width: number) => Math.floor(width / 2) + 2

/** Columns from the trunk to a line that runs right of a box (loops included). */
const rightClearance = (right: number) => right + 1

/** Each box of the line stands alone on its level, so nothing stands in the way left of the passed boxes. */
function aloneOnLevels(diagram: ClassDiagram, levelOf: Map<string, number>, ids: string[]): boolean {
  const levels = ids.map(id => levelOf.get(id)!)
  return new Set(levels).size === levels.length && diagram.classes.every(cls => !levels.includes(levelOf.get(cls.id)!) || ids.includes(cls.id))
}

/**
 * Lone lines back over single boxes (the lines that need no pair to keep
 * apart) that run left of the boxes they pass, where that takes fewer columns
 * than right of them. `twoWay` holds the boxes each line passes.
 */
export function findLeftTwoWayLines(diagram: ClassDiagram, levelOf: Map<string, number>, twoWay: Map<ClassRelationship, string[]>, boxReach: BoxReach): Set<ClassRelationship> {
  const hasLineBack = (rel: ClassRelationship) => diagram.relationships.some(other => other.from === rel.to && other.to === rel.from)
  const cheaperLeft = (passed: string[]) => Math.max(...passed.map(id => leftClearance(boxReach.get(id)!.width))) < Math.max(...passed.map(id => rightClearance(boxReach.get(id)!.right)))
  const goesLeft = ([rel, passed]: [ClassRelationship, string[]]) =>
    passed.length > 0 && !hasLineBack(rel) && aloneOnLevels(diagram, levelOf, [rel.from, rel.to, ...passed]) && cheaperLeft(passed)
  return new Set([...twoWay].filter(goesLeft).map(([rel]) => rel))
}

/** Columns the picture must move right so that the labels of left two-way lines (padded, left of their line) stay on the canvas. */
export function leftLabelShift(ports: Ports): number {
  const room = (rel: ClassRelationship) => paddedLabelWidth(rel.label!) - ports.fromX.get(rel)!
  return Math.max(0, ...[...ports.twoWayLeft].filter(rel => rel.label !== undefined).map(room))
}
