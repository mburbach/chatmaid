// ============================================================================
// ER diagrams — crossings of the pieces in a gap
//
// Costs for horizontal pieces ("segments") and vertical lines meeting in one
// gap, and the order of the segments with the fewest crossings.
// ============================================================================

import { checkBudget } from '../../core/budget.js'
import type { ErRelationship } from './types.js'

/** A horizontal piece in a gap, with the x of its stubs going up and down. */
export interface Segment {
  rel: ErRelationship
  ups: number[]
  downs: number[]
  lo: number
  hi: number
}

/** A vertical stub in a gap. A stub of a detour column belongs to no box side. */
export interface Stub {
  rel: ErRelationship
  x: number
  up: boolean
  down: boolean
  side?: string
}

export function segment(rel: ErRelationship, ups: number[], downs: number[]): Segment {
  const xs = [...ups, ...downs]
  return { rel, ups, downs, lo: Math.min(...xs), hi: Math.max(...xs) }
}

/**
 * Cost of a vertical line at x meeting segment s. Lying on a stub of s would
 * look joined (`├`, `┤`) and costs as much as ten crossings.
 */
export function hit(x: number, s: Segment): number {
  if (s.ups.includes(x) || s.downs.includes(x)) return 10
  return x > s.lo && x < s.hi ? 1 : 0
}

/** Cost of a lying above b: b comes up through a, a goes down through b. */
function above(a: Segment, b: Segment): number {
  let cost = 0
  for (const x of b.ups) cost += hit(x, a)
  for (const x of a.downs) cost += hit(x, b)
  return cost
}

/** Order of the segments of one gap with the fewest crossings, and its cost. */
export function orderLanes(segs: Segment[]): { order: Segment[]; cost: number } {
  const total = (order: Segment[]) => {
    let cost = 0
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) cost += above(order[i]!, order[j]!)
    }
    return cost
  }
  if (segs.length > 6) {
    // Many segments: insert each one at its cheapest position.
    let order: Segment[] = []
    for (const s of segs) {
      let best = order.length
      let bestCost = Infinity
      for (let i = 0; i <= order.length; i++) {
        checkBudget()
        const cost = total([...order.slice(0, i), s, ...order.slice(i)])
        if (cost < bestCost) { best = i; bestCost = cost }
      }
      order = [...order.slice(0, best), s, ...order.slice(best)]
    }
    return { order, cost: total(order) }
  }
  // Few segments: try every order, on a tie the first one wins.
  let best = segs
  let bestCost = total(segs)
  const permute = (rest: Segment[], done: Segment[]) => {
    if (rest.length === 0) {
      const cost = total(done)
      if (cost < bestCost) { best = done; bestCost = cost }
      return
    }
    rest.forEach((s, i) => permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...done, s]))
  }
  permute(segs, [])
  return { order: best, cost: bestCost }
}
