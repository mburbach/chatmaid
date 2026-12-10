// ============================================================================
// Class diagram two-way lines over several levels
//
// Two lines between the same two boxes, one in each direction, with levels
// between the boxes (or a single line back over several levels). Both would
// detour around the boxes in between on the same column. Each of them gets an
// own port on both boxes (see ports.ts), right of the trunk of the box and
// clear of the boxes in between, so each runs straight down or up on a column
// of its own. Its label stands right of it. Where a level in between holds
// several boxes, the lines to them leave on a port each, under the box they
// reach, so none of them shares the trunk with the lines beside it.
// ============================================================================

import { splitLines } from '../../core/multiline-draw.js'
import type { DrawContext } from './draw-context.js'
import { paddedLabelWidth } from './layout.js'
import type { DrawnRoute } from './route.js'
import type { ClassDiagram, ClassRelationship } from './types.js'

/** Boxes on the levels between the two boxes of a line (none for lines between neighbours). */
export function boxesBetween(rel: ClassRelationship, diagram: ClassDiagram, levelOf: Map<string, number>): string[] {
  const [low, high] = [levelOf.get(rel.from)!, levelOf.get(rel.to)!].sort((a, b) => a - b)
  return diagram.classes.map(cls => cls.id).filter(id => levelOf.get(id)! > low! && levelOf.get(id)! < high!)
}

/** True if each level between the boxes of a line holds one box. */
function oneBoxPerLevel(rel: ClassRelationship, diagram: ClassDiagram, levelOf: Map<string, number>): boolean {
  const levels = boxesBetween(rel, diagram, levelOf).map(id => levelOf.get(id)!)
  return new Set(levels).size === levels.length
}

/**
 * Lines over more than one level that get ports of their own, with the boxes they pass:
 * lines that have a line back between the same two boxes, and a lone line back
 * (a line back needs no pair to keep apart) over single boxes. Beside a pair of lines the
 * ports of the box are matched to the line's other end (see alignAnchoredPorts in ports.ts).
 */
export function findTwoWaySkipLines(diagram: ClassDiagram, levelOf: Map<string, number>): Map<ClassRelationship, string[]> {
  const skipsLevels = (rel: ClassRelationship) => Math.abs(levelOf.get(rel.from)! - levelOf.get(rel.to)!) > 1
  const hasLineBack = (rel: ClassRelationship) => diagram.relationships.some(other => other.from === rel.to && other.to === rel.from)
  const eligible = (rel: ClassRelationship) => (hasLineBack(rel) || (levelOf.get(rel.from)! > levelOf.get(rel.to)! && oneBoxPerLevel(rel, diagram, levelOf)))
  const found = diagram.relationships.filter(rel => skipsLevels(rel) && eligible(rel))
  return new Map(found.map(rel => [rel, boxesBetween(rel, diagram, levelOf)]))
}

/**
 * Lines between an end of a two-way line and a box it passes on a level of
 * several boxes. Each such box keeps a line of its own: the line runs straight
 * on a port at the column of the passed box instead of sharing the trunk.
 */
export function findFollowLines(diagram: ClassDiagram, levelOf: Map<string, number>, twoWay: Map<ClassRelationship, string[]>): Set<ClassRelationship> {
  const crowded = (id: string) => diagram.classes.filter(cls => levelOf.get(cls.id) === levelOf.get(id)).length > 1
  const ends = new Set([...twoWay.keys()].flatMap(rel => [rel.from, rel.to]))
  const passed = new Set([...twoWay.values()].flat())
  const crowdedPassed = new Set([...passed].filter(crowded))
  const links = (end: string, box: string) => ends.has(end) && !passed.has(end) && crowdedPassed.has(box)
  const neighbouring = (rel: ClassRelationship) => Math.abs(levelOf.get(rel.from)! - levelOf.get(rel.to)!) === 1
  return new Set(diagram.relationships.filter(rel => neighbouring(rel) && (links(rel.from, rel.to) || links(rel.to, rel.from))))
}

/** First rows a label of this height can start on, from the middle of the rows top..bottom outwards. */
function rowsFromMiddle(top: number, bottom: number, height: number): number[] {
  const middle = Math.floor((top + bottom - height + 1) / 2)
  const rows = Array.from({ length: bottom - top + 2 - height }, (_, i) => middle + (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2))
  return rows.filter(row => row >= top && row + height - 1 <= bottom)
}

/**
 * Write a label (padded) at column x on the first row from the middle of the rows top..bottom where it fits, else on the middle one.
 * With `firstRow` it takes the first row from there down where it fits. Returns the row it starts on.
 */
export function drawLabelInFreeRows(ctx: DrawContext, label: string, x: number, top: number, bottom: number, firstRow?: number): number {
  const lines = splitLines(label)
  const fromMiddle = rowsFromMiddle(top, bottom, lines.length)
  const rows = firstRow === undefined ? fromMiddle : fromMiddle.filter(row => row >= firstRow).sort((a, b) => a - b)
  const y = rows.find(row => ctx.canvas.areaFree(x, row, paddedLabelWidth(label), lines.length, 0)) ?? rows[0] ?? top
  lines.forEach((line, i) => {
    const padded = ` ${line} `
    ctx.canvas.grow(x + padded.length, y + i + 1)
    for (let k = 0; k < padded.length; k++) ctx.canvas.set(x + k, y + i, padded[k]!, 'text')
  })
  return y
}

/** The label stands right of the straight line (left of it on a left port), at the first row from the middle of the line where it fits. */
export function drawTwoWayLabel(ctx: DrawContext, { route: r }: DrawnRoute): void {
  const x = r.leftOfBoxes ? r.fromCX - paddedLabelWidth(r.rel.label!) : r.fromCX + 1
  drawLabelInFreeRows(ctx, r.rel.label!, x, Math.min(r.fromBY, r.toBY) + 1, Math.max(r.fromP.y, r.toTY) - 1)
}
