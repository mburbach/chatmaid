// ============================================================================
// Class diagram skip lines
//
// Which lines over more than one level get an own port at their target (see
// ports.ts), so they run on a column of their own and end in an arrow of their
// own instead of sharing the last piece of the lines beside them. The rules
// only read the diagram and its levels: the boxes are not placed yet.
// ============================================================================

import { boxesBetween } from './two-way-skip.js'
import type { ClassDiagram, ClassRelationship } from './types.js'

/** Lines that run from a level to a lower one. */
export function downLines(diagram: ClassDiagram, levelOf: Map<string, number>): ClassRelationship[] {
  return diagram.relationships.filter(rel => levelOf.get(rel.from)! < levelOf.get(rel.to)!)
}

/** What the rules for one diagram need to know about its lines. */
interface SkipContext {
  down: ClassRelationship[]
  levelOf: Map<string, number>
  /** Lines on ports of their own already: fork and pair lines. */
  own: Set<ClassRelationship>
  /** Declaration index per box: boxes of a level stand in this order, so later ones lie right. */
  order: Map<string, number>
  passed: (rel: ClassRelationship) => string[]
}

const span = ({ levelOf }: SkipContext, rel: ClassRelationship) => levelOf.get(rel.to)! - levelOf.get(rel.from)!

/** Lines from the level above into the target of `rel`. */
const above = (ctx: SkipContext, rel: ClassRelationship) => ctx.down.filter(other => other.to === rel.to && span(ctx, other) === 1)

/** A label or a cardinality at the target on a line that has no ports of its own: the skip line must not run into it. */
const isDecorated = (ctx: SkipContext, rel: ClassRelationship) => !ctx.own.has(rel) && (rel.label !== undefined || rel.toCardinality !== undefined)

/** The only child of the source, if it stands on a passed level: it hangs right below the source, in the way of the straight line. */
function blockingChild(ctx: SkipContext, rel: ClassRelationship): string | undefined {
  const others = ctx.down.filter(other => other.from === rel.from && other.to !== rel.to)
  const child = others.length === 1 ? others[0]!.to : undefined
  const soleChild = child !== undefined && ctx.passed(rel).includes(child) && ctx.down.filter(other => other.to === child).length === 1
  return soleChild ? child : undefined
}

/** The boxes that feed the target of `rel` hang under its source only, so the skip port stands right of the source's own column. */
const trunkUnderSource = (ctx: SkipContext, rel: ClassRelationship) =>
  above(ctx, rel).every(line => ctx.down.filter(other => other.to === line.from).every(other => other.from === rel.from))

/**
 * A box all of whose parents are declared after the source: it stands right of
 * the source's children, not in the way of a line down the source's column.
 * Only where the trunk of the target is under the source, which puts the
 * skip port between those boxes and the source's children.
 */
const standsRight = (ctx: SkipContext, rel: ClassRelationship, id: string) => trunkUnderSource(ctx, rel)
  && ctx.down.filter(other => other.to === id).every(other => ctx.order.get(other.from)! > ctx.order.get(rel.from)!)

/** On every passed level the line has a way: one box, or only boxes that feed the target, hang under the source or stand right of it. */
function fitsPassedLevels(ctx: SkipContext, rel: ClassRelationship): boolean {
  const feeds = (id: string) => above(ctx, rel).some(other => other.from === id)
  const levelFits = (level: number) => {
    const boxes = ctx.passed(rel).filter(id => ctx.levelOf.get(id) === level)
    return boxes.length === 1 || boxes.every(id => feeds(id) || id === blockingChild(ctx, rel) || standsRight(ctx, rel, id))
  }
  return [...new Set(ctx.passed(rel).map(id => ctx.levelOf.get(id)!))].every(levelFits)
}

/**
 * No box beside the source with lines of its own, which the sideways piece of
 * the skip line would cross. Only boxes declared later lie right of the source.
 * Lines into the same target and into boxes right of the source's children keep out of the way.
 */
function aloneAtSource(ctx: SkipContext, rel: ClassRelationship): boolean {
  const crossing = (other: ClassRelationship) => other.from !== rel.from && ctx.levelOf.get(other.from) === ctx.levelOf.get(rel.from)
    && ctx.order.get(other.from)! > ctx.order.get(rel.from)! && !(other.to === rel.to && trunkUnderSource(ctx, rel)) && !standsRight(ctx, rel, other.to)
  return !ctx.down.some(crossing)
}

/** The line detours round its child and would end sideways in the shared trunk piece of the other lines into the target. */
const sharesTrunk = (ctx: SkipContext, rel: ClassRelationship) => ctx.down.some(other => other !== rel && other.to === rel.to && !ctx.own.has(other))

/** The line has a decorated line beside it, or detours round its child next to the trunk or a line of own ports into the target. */
function needsPort(ctx: SkipContext, rel: ClassRelationship): boolean {
  const detours = blockingChild(ctx, rel) !== undefined
  return above(ctx, rel).some(other => isDecorated(ctx, other)) || (detours && (sharesTrunk(ctx, rel) || above(ctx, rel).some(other => ctx.own.has(other))))
}

function makeContext(diagram: ClassDiagram, levelOf: Map<string, number>, own: Set<ClassRelationship>): SkipContext {
  return {
    down: downLines(diagram, levelOf),
    levelOf,
    own,
    order: new Map(diagram.classes.map((cls, i) => [cls.id, i])),
    passed: rel => boxesBetween(rel, diagram, levelOf),
  }
}

/** The rules of this file for each line over more than one level, with the boxes it passes. */
function collectSkipLines(diagram: ClassDiagram, levelOf: Map<string, number>, own: Set<ClassRelationship>, extra: (ctx: SkipContext, rel: ClassRelationship) => boolean): Map<ClassRelationship, string[]> {
  const ctx = makeContext(diagram, levelOf, own)
  const found = ctx.down.filter(rel => span(ctx, rel) > 1 && needsPort(ctx, rel) && fitsPassedLevels(ctx, rel) && aloneAtSource(ctx, rel) && extra(ctx, rel))
  return new Map(found.map(rel => [rel, ctx.passed(rel)]))
}

/**
 * Lines over more than one level into a box that also takes a line with a label
 * or a cardinality at the target from the level above (a line on own ports has
 * its piece to itself), with the boxes they pass. Each level in between must
 * hold one box, or only boxes that feed the target, hang under the source or
 * stand right of it: the line has no way around a crowd.
 */
export function findSkipLines(diagram: ClassDiagram, levelOf: Map<string, number>, own: Set<ClassRelationship>): Map<ClassRelationship, string[]> {
  return collectSkipLines(diagram, levelOf, own, () => true)
}

/** The skip lines that detour round the only child of their source. */
export function findDetouringSkipLines(diagram: ClassDiagram, levelOf: Map<string, number>, own: Set<ClassRelationship>): Map<ClassRelationship, string[]> {
  return collectSkipLines(diagram, levelOf, own, (ctx, rel) => blockingChild(ctx, rel) !== undefined)
}

/** Boxes that have a parent declared after the source on its level, or a passed parent that has: they stand right of a line down the source's column. */
function pulledRight(ctx: SkipContext, rel: ClassRelationship, id: string): boolean {
  return ctx.down.filter(other => other.to === id).some(parent => {
    const beside = ctx.levelOf.get(parent.from) === ctx.levelOf.get(rel.from) && ctx.order.get(parent.from)! > ctx.order.get(rel.from)!
    return beside || (ctx.passed(rel).includes(parent.from) && pulledRight(ctx, rel, parent.from))
  })
}

/** Nothing declared before the source, on its level, sends a line down: the sideways piece of a line leaving left meets none. */
const nothingLeftOfSource = (ctx: SkipContext, rel: ClassRelationship) =>
  !ctx.down.some(other => ctx.levelOf.get(other.from) === ctx.levelOf.get(rel.from) && ctx.order.get(other.from)! < ctx.order.get(rel.from)!)

/** Each level in between holds one box and every such box stands right of the source's column. */
const passesRightOfSource = (ctx: SkipContext, rel: ClassRelationship) => {
  const levels = ctx.passed(rel).map(id => ctx.levelOf.get(id)!)
  return new Set(levels).size === levels.length && ctx.passed(rel).every(id => pulledRight(ctx, rel, id))
}

/** The only line over more than one level into its target, with a decorated line from above and none on own ports beside it. */
const soleDecoratedSkip = (ctx: SkipContext, rel: ClassRelationship) =>
  ctx.down.filter(other => other.to === rel.to && span(ctx, other) > 1).length === 1
  && above(ctx, rel).some(other => isDecorated(ctx, other)) && !above(ctx, rel).some(other => ctx.own.has(other))

/**
 * Skip lines that could not go right of the boxes they pass, because a box
 * declared after the source sends lines down on its level, but have a free way
 * left: nothing left of the source, and the boxes they pass stand right of
 * the source's column. Their port lies left of the trunk of the target.
 */
export function findLeftSkipLines(diagram: ClassDiagram, levelOf: Map<string, number>, own: Set<ClassRelationship>): Map<ClassRelationship, string[]> {
  const rightFound = findSkipLines(diagram, levelOf, own)
  const ctx = makeContext(diagram, levelOf, own)
  const found = ctx.down.filter(rel => span(ctx, rel) > 1 && !rightFound.has(rel) && soleDecoratedSkip(ctx, rel) && !aloneAtSource(ctx, rel)
    && nothingLeftOfSource(ctx, rel) && passesRightOfSource(ctx, rel))
  return new Map(found.map(rel => [rel, ctx.passed(rel)]))
}
