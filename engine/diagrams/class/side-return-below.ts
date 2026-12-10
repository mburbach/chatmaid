// ============================================================================
// Class diagram lines back that leave their source at its bottom
//
// Of several lines back into one box, the sources of one level stand side by
// side. Only the leftmost one can leave at its left wall: a line leaving the
// wall of a box further right would run through the sources left of it. Such a
// line leaves at the bottom of its source instead, runs left under the boxes
// beside it and then up its piece left of all of them (see side-return.ts).
// ============================================================================

import type { DrawContext } from './draw-context.js'
import { centerX, type PlacedClass } from './layout.js'
import { NO_RESERVE, type LaneReserve } from './lanes.js'
import type { Route } from './route.js'
import type { ClassRelationship } from './types.js'

/** Rows below the level besides the runs: one for the vertical pieces. */
const ROWS_BESIDE_RUNS = 1

/** Sources of the lines that leave at the bottom of their level `level`. */
const sourcesBelow = (rels: Iterable<ClassRelationship>, level: number, levelOf: Map<string, number>) =>
  new Set([...rels].filter(rel => levelOf.get(rel.from) === level).map(rel => rel.from))

/**
 * Lines of the group that leave at the bottom: those from a box with another source of the group left of it on its level (by the final positions),
 * and those to a farther target than the first line's, which would otherwise start at the wall on the first line's row.
 */
export function leavingBelow(group: ClassRelationship[], levelOf: Map<string, number>, placed: Map<string, PlacedClass>): ClassRelationship[] {
  const leftOf = (rel: ClassRelationship) => group.some(other => other.from !== rel.from && levelOf.get(other.from) === levelOf.get(rel.from) && placed.get(other.from)!.x < placed.get(rel.from)!.x)
  return group.filter(rel => leftOf(rel) || rel.to !== group[0]!.to)
}

/**
 * Keep rows free below the level of each of these lines' source for the runs under the boxes beside it,
 * on top of the rows its lanes take: one row for the pieces and one run row per source, since lines of different sources never share a run.
 * `planned` lines (already on the level) have their rows.
 */
export function reserveRowsBelow(rels: ClassRelationship[], levelOf: Map<string, number>, reserves: Map<number, LaneReserve>, planned: Set<ClassRelationship>): void {
  const rowsFor = (lines: Iterable<ClassRelationship>, level: number) => {
    const sources = sourcesBelow(lines, level, levelOf).size
    return sources === 0 ? 0 : ROWS_BESIDE_RUNS + sources
  }
  for (const level of new Set(rels.map(rel => levelOf.get(rel.from)!))) {
    const reserve = reserves.get(level) ?? NO_RESERVE
    const missing = rowsFor([...planned, ...rels], level) - rowsFor(planned, level)
    reserves.set(level, { ...reserve, below: reserve.below + missing })
  }
}

/** Other lines that leave the bottom of the box or enter it from below: the columns they use. */
function bottomColumns(ctx: DrawContext, rel: ClassRelationship, box: PlacedClass): Set<number> {
  const { levelOf, ports } = ctx.layout
  const level = levelOf.get(box.cls.id)!
  const used = ctx.diagram.relationships.filter(other => other !== rel && other.from !== other.to && !(other.from === rel.from && ports.sideBelow.has(other)))
  const leaves = used.filter(other => other.from === box.cls.id && levelOf.get(other.to)! > level)
  const enters = used.filter(other => other.to === box.cls.id && levelOf.get(other.from)! > level)
  return new Set([...leaves.map(other => ports.fromX.get(other) ?? centerX(box)), ...enters.map(other => ports.toX.get(other) ?? centerX(box))])
}

/** Columns of the box from its centre outwards, one step at a time, to the side the run goes (the end columns stay corners of the box). */
function columnsTowards(box: PlacedClass, right: boolean): number[] {
  const count = right ? box.x + box.width - 1 - centerX(box) : centerX(box) - box.x
  return [...Array(count).keys()].map(i => right ? centerX(box) + i : centerX(box) - i)
}

/** Column where the line leaves the bottom of its source: the centre, or the nearest column towards the side the run goes (left, or right for a line that runs right of the boxes) that no other line uses. */
export function belowColumn(ctx: DrawContext, rel: ClassRelationship, box: PlacedClass): number {
  const used = bottomColumns(ctx, rel, box)
  const free = columnsTowards(box, ctx.layout.ports.sideRight.has(rel)).find(column => !used.has(column))
  return free ?? centerX(box)
}

/**
 * Row of the sideways run: below every box of the level and its lanes, one row per source.
 * The sources of lines that run left go from the left one (the run nearest the boxes) to the right one, those of lines that run right after them,
 * so the run of a source lies below the stubs of the sources whose runs it passes.
 */
export function belowRow(ctx: DrawContext, rel: ClassRelationship): number {
  const { levelBands, levelOf, ports, placed } = ctx.layout
  const level = levelOf.get(rel.from)!
  const band = levelBands[level]!
  const lines = [...new Set([...ports.sideBelow, rel])].filter(other => levelOf.get(other.from) === level)
  const sourceX = (side: boolean) => [...new Set(lines.filter(line => ports.sideRight.has(line) === side).map(line => line.from))].map(id => ({ id, x: placed.get(id)!.x }))
  const sources = [...sourceX(false).sort((a, b) => a.x - b.x), ...sourceX(true).sort((a, b) => b.x - a.x)].map(({ id }) => id)
  return band.bottom + band.reserve.below - (sources.length - 1 - sources.indexOf(rel.from))
}

/** Does the canvas already hold one of these characters at (x, y)? */
export const holds = (ctx: DrawContext, x: number, y: number, chars: string) => chars.includes(ctx.canvas.at(x, y) ?? ' ')

/**
 * From the bottom of the source down and sideways to the piece (left, or right for a line that runs right of the boxes), which starts here.
 * Lines of one source share the way: where another run ends, the corner becomes a junction.
 */
export function drawExitBelow(ctx: DrawContext, r: Route): void {
  const { canvas, useAscii } = ctx
  const [x, y] = [r.sideRight ?? r.sideReturn!, r.belowRow!]
  const right = r.sideRight !== undefined
  const [first, last] = right ? [r.fromCX, x] : [x, r.fromCX]
  const [outerEnd, startCorner] = right ? ['┘┴', '└'] : ['└┴', '┘']
  for (let column = first; column <= last; column++) {
    if (!holds(ctx, column, y, outerEnd + startCorner)) canvas.set(column, y, r.lineH, 'line')
    else canvas.set(column, y, '┴', 'junction')
  }
  for (let row = r.fromBY + 1; row < y; row++) canvas.set(r.fromCX, row, r.lineV, 'line')
  if (useAscii) return
  const corner = holds(ctx, x, y, '╌─┴') ? '┴' : right ? '┘' : '└'
  canvas.set(x, y, corner, corner === '┴' ? 'junction' : 'corner')
  const start = holds(ctx, r.fromCX, y, '╌─┴')
  canvas.set(r.fromCX, y, start ? '┴' : startCorner, start ? 'junction' : 'corner')
  canvas.set(r.fromCX, r.fromBY, '┬', 'junction')
}
