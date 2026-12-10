// ============================================================================
// ER diagrams — detour columns
// ============================================================================

import type { ErRelationship } from './types.js'
import { type ErLayout, centerX, rowSpan } from './layout.js'
import { route } from './gaps.js'

type Range = [number, number]

/**
 * A column for each relationship across more than one row (no. 20): in a free
 * gap between the boxes of the rows it spans, or left or right of all of
 * them. The column keeps one character away from boxes, from horizontal
 * relationships of the rows in between and from other detour columns. The
 * column with the fewest crossings wins, then the shortest route, on a tie
 * the one further right. Columns left of all boxes move all boxes right.
 */
export function chooseDetourColumns(layout: ErLayout): Map<ErRelationship, number> {
  const detours = new Map<ErRelationship, number>()
  for (const rel of layout.vertical) {
    const [ru, rl] = rowSpan(layout, rel)
    if (rl - ru < 2) continue
    detours.set(rel, chooseColumn(layout, rel, detours))
  }
  shiftBoxesRight(layout, detours)
  return detours
}

/** Columns a detour of rel must not use, as inclusive ranges. */
function blockedRanges(layout: ErLayout, rel: ErRelationship, detours: Map<ErRelationship, number>): Range[] {
  const { placed, rows, rowOf } = layout
  const [ru, rl] = rowSpan(layout, rel)
  const blocked: Range[] = []
  for (let r = ru; r <= rl; r++) {
    for (const id of rows[r]!) {
      const p = placed.get(id)!
      blocked.push([p.x - 1, p.x + p.width + (p.loops?.plan.extent ?? 0)])
    }
  }
  for (const other of layout.diagram.relationships) {
    const r = rowOf.get(other.entity1)
    if (r === undefined || r !== rowOf.get(other.entity2) || r <= ru || r >= rl) continue
    const a = placed.get(other.entity1)!
    const b = placed.get(other.entity2)!
    blocked.push([Math.min(a.x, b.x) - 1, Math.max(a.x + a.width, b.x + b.width)])
  }
  for (const col of detours.values()) blocked.push([col - 1, col + 1])
  return blocked
}

/**
 * Candidate columns: both ends of each free stretch and the spot in it
 * closest to the ideal column. Far left and far right are always free.
 */
function candidateColumns(blocked: Range[], right: number, reserve: number, ideal: number): number[] {
  const candidates = new Set<number>()
  let runStart: number | undefined
  for (let x = -1 - reserve; x <= right + reserve + 1; x++) {
    const free = x <= right + reserve && !blocked.some(([from, to]) => x >= from && x <= to)
    if (free && runStart === undefined) runStart = x
    if (!free && runStart !== undefined) {
      const runEnd = x - 1
      candidates.add(runStart).add(runEnd).add(Math.min(Math.max(ideal, runStart), runEnd))
      runStart = undefined
    }
  }
  return [...candidates].sort((a, b) => a - b)
}

/** The candidate column with the fewest crossings, then the shortest route. */
function chooseColumn(layout: ErLayout, rel: ErRelationship, detours: Map<ErRelationship, number>): number {
  const blocked = blockedRanges(layout, rel, detours)
  const right = Math.max(...blocked.map(([, to]) => to))
  const reserve = 3 * (detours.size + 1)
  const c1 = centerX(layout.placed.get(rel.entity1)!)
  const c2 = centerX(layout.placed.get(rel.entity2)!)
  const ideal = Math.floor((c1 + c2) / 2)
  let best = right + 1
  let bestCost = Infinity
  for (const x of candidateColumns(blocked, right, reserve, ideal)) {
    const trial = new Map(detours).set(rel, x)
    const cost = route(layout, trial).crossings * 50 + Math.abs(x - c1) + Math.abs(x - c2)
    if (cost <= bestCost) {  // on a tie the one further right
      best = x
      bestCost = cost
    }
  }
  return best
}

/** Move all boxes and columns right, if a column lies left of all boxes. */
function shiftBoxesRight(layout: ErLayout, detours: Map<ErRelationship, number>): void {
  const shift = Math.max(0, ...[...detours.values()].map(col => -col))
  if (shift <= 0) return
  for (const p of layout.placed.values()) p.x += shift
  for (const [rel, col] of detours) detours.set(rel, col + shift)
}
