// ============================================================================
// ER diagrams — routing with fixed detour columns
//
// Each gap holds horizontal pieces ("segments") with stubs going up and down,
// and vertical lines passing through. This file collects them for the current
// attachment points, moves stubs that would merge, and orders the segments of
// each gap.
// ============================================================================

import type { ErRelationship } from './types.js'
import { type ErLayout, type PlacedEntity, centerX, rowSpan, upperAndLower } from './layout.js'
import { type BoxSide, idOfSide, roomsOfSide, sideKey, sortedSides, spreadAttachments } from './attachments.js'
import { type Segment, type Stub, hit, orderLanes, segment } from './crossings.js'

/** Everything that depends on the detour columns, shared by the routing steps. */
interface RouteContext {
  layout: ErLayout
  detours: Map<ErRelationship, number>
  /** Vertical relationships between neighboring rows and those with a detour. */
  routed: ErRelationship[]
  sides: Map<string, ErRelationship[]>
  /** x of the attachment points of each box side; stubs may move them. */
  pos: Map<string, number[]>
  attachX: (p: PlacedEntity, side: BoxSide, rel: ErRelationship) => number
}

/** Segments, passing lines and stubs per gap. */
interface Gaps {
  segs: Map<number, Segment[]>
  through: Map<number, number[]>
  stubs: Map<number, Stub[]>
}

/**
 * Route all vertical relationships between neighboring rows, those with a
 * column in `detours`, and all jumps. Returns the attachment points, the
 * relationships of each box side, the lanes of each gap and the number of
 * crossings.
 */
export function route(layout: ErLayout, detours: Map<ErRelationship, number>) {
  const ctx = createContext(layout, detours)
  const built = separateMergingStubs(ctx)
  return { attachX: ctx.attachX, sides: ctx.sides, ...orderGaps(built) }
}

function createContext(layout: ErLayout, detours: Map<ErRelationship, number>): RouteContext {
  const routed = layout.vertical.filter(rel => {
    const [ru, rl] = rowSpan(layout, rel)
    return rl - ru < 2 || detours.has(rel)
  })
  const sides = sortedSides(layout, routed, detours)
  const pos = spreadAttachments(layout, sides)
  const attachX = (p: PlacedEntity, side: BoxSide, rel: ErRelationship) => {
    const key = sideKey(p.entity.id, side)
    const i = sides.get(key)?.indexOf(rel) ?? -1
    return i < 0 ? centerX(p) : pos.get(key)![i]!
  }
  return { layout, detours, routed, sides, pos, attachX }
}

// ============================================================================
// Collecting the pieces of each gap
// ============================================================================

function add<T>(map: Map<number, T[]>, gap: number, item: T): void {
  if (!map.has(gap)) map.set(gap, [])
  map.get(gap)!.push(item)
}

/** Segments, passing lines and stubs per gap, for the current attachment points. */
function collectGaps(ctx: RouteContext): Gaps {
  const gaps: Gaps = { segs: new Map(), through: new Map(), stubs: new Map() }
  // Order on a tie: detours first, then jumps, then the rest.
  addDetourPieces(ctx, gaps)
  addJumpPieces(ctx, gaps)
  addNeighborPieces(ctx, gaps)
  return gaps
}

/** Pieces of the relationships across more than one row. */
function addDetourPieces(ctx: RouteContext, { segs, through, stubs }: Gaps): void {
  const { layout, detours, routed, attachX } = ctx
  for (const rel of routed) {
    const col = detours.get(rel)
    if (col === undefined) continue
    const [upper, lower] = upperAndLower(layout, rel)
    const [ru, rl] = rowSpan(layout, rel)
    const top = attachX(upper, 'bottom', rel)
    const bot = attachX(lower, 'top', rel)
    add(segs, ru, segment(rel, [top], [col]))
    add(stubs, ru, { rel, x: top, up: true, down: false, side: sideKey(upper.entity.id, 'bottom') })
    add(stubs, ru, { rel, x: col, up: false, down: true })
    for (let g = ru + 1; g < rl - 1; g++) {
      add(through, g, col)
      add(stubs, g, { rel, x: col, up: true, down: true })
    }
    add(segs, rl - 1, segment(rel, [col], [bot]))
    add(stubs, rl - 1, { rel, x: col, up: true, down: false })
    add(stubs, rl - 1, { rel, x: bot, up: false, down: true, side: sideKey(lower.entity.id, 'top') })
  }
}

/** Pieces of the jumps over boxes of the same row. */
function addJumpPieces(ctx: RouteContext, { segs, stubs }: Gaps): void {
  const { layout, attachX } = ctx
  for (const rel of layout.jumps) {
    const r = layout.rowOf.get(rel.entity1)!
    const ups = [rel.entity1, rel.entity2].map(id => {
      const x = attachX(layout.placed.get(id)!, 'bottom', rel)
      add(stubs, r, { rel, x, up: true, down: false, side: sideKey(id, 'bottom') })
      return x
    })
    add(segs, r, segment(rel, ups, []))
  }
}

/** Pieces of the relationships between neighboring rows. */
function addNeighborPieces(ctx: RouteContext, { segs, through, stubs }: Gaps): void {
  const { layout, detours, routed, attachX } = ctx
  for (const rel of routed) {
    if (detours.has(rel)) continue
    const [upper, lower] = upperAndLower(layout, rel)
    const gap = rowSpan(layout, rel)[0]
    const top = attachX(upper, 'bottom', rel)
    const bot = attachX(lower, 'top', rel)
    add(stubs, gap, { rel, x: top, up: true, down: false, side: sideKey(upper.entity.id, 'bottom') })
    add(stubs, gap, { rel, x: bot, up: false, down: true, side: sideKey(lower.entity.id, 'top') })
    if (top === bot) add(through, gap, top)
    else add(segs, gap, segment(rel, [top], [bot]))
  }
}

// ============================================================================
// Stubs that would merge
// ============================================================================

/**
 * Move a stub to the next free column of its box side, keeping the order on
 * the side. With `keepRooms` the labels of the side keep their room. Returns
 * false if the stub belongs to no side or there is no room.
 */
function moveStubAside(ctx: RouteContext, stub: Stub, stubs: Stub[], keepRooms: boolean): boolean {
  if (!stub.side) return false
  const p = ctx.layout.placed.get(idOfSide(stub.side))!
  const xs = ctx.pos.get(stub.side)!
  const i = ctx.sides.get(stub.side)!.indexOf(stub.rel)
  const rooms = roomsOfSide(ctx.layout, stub.side, ctx.sides.get(stub.side)!)
  const gap = (room: number) => (keepRooms ? Math.max(1, room) : 1)
  const lo = i > 0 ? xs[i - 1]! + gap(rooms[i - 1]!) : p.x + 1
  const hi = i < xs.length - 1 ? xs[i + 1]! - gap(rooms[i]!) : p.x + p.width - 2
  const taken = new Set(stubs.filter(s => s.rel !== stub.rel).map(s => s.x))
  for (let d = 1; d <= p.width; d++) {
    for (const x of [xs[i]! - d, xs[i]! + d]) {
      if (x >= lo && x <= hi && !taken.has(x)) { xs[i] = x; return true }
    }
  }
  return false
}

/**
 * Within one gap, move one stub that would merge with another one. Either of
 * the two may move; the labels keep their room if any move allows it.
 * Returns true if a stub moved.
 */
function moveOneMergingStub(ctx: RouteContext, list: Stub[]): boolean {
  for (const u of list) {
    if (!u.up) continue
    const d = list.find(s => s.down && s.x === u.x && s.rel !== u.rel)
    if (!d) continue
    for (const keepRooms of [true, false]) {
      if (moveStubAside(ctx, d, list, keepRooms) || moveStubAside(ctx, u, list, keepRooms)) return true
    }
  }
  return false
}

/**
 * A stub arriving from above in the same column in which another
 * relationship continues downwards would merge with it into `├`. One of
 * the two moves aside (no. 23). Returns the gaps for the final attachment points.
 */
function separateMergingStubs(ctx: RouteContext): Gaps {
  let built = collectGaps(ctx)
  for (let round = 0; round < 50; round++) {
    let moved = false
    for (const list of built.stubs.values()) {
      moved = moveOneMergingStub(ctx, list)
      if (moved) break
    }
    if (!moved) break
    built = collectGaps(ctx)
  }
  return built
}

// ============================================================================
// Lanes and crossings
// ============================================================================

/** Order the segments of each gap and add up the crossings. */
function orderGaps(built: Gaps): { gapLanes: Map<number, ErRelationship[]>; crossings: number } {
  const gapLanes = new Map<number, ErRelationship[]>()
  let crossings = 0
  for (const [gap, list] of built.segs) {
    const { order, cost } = orderLanes(list)
    gapLanes.set(gap, order.map(s => s.rel))
    crossings += cost
    for (const x of built.through.get(gap) ?? []) {
      for (const s of list) crossings += hit(x, s)
    }
  }
  return { gapLanes, crossings }
}
