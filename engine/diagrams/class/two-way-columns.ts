// ============================================================================
// Class diagram columns of two-way lines beside crowded levels
//
// A two-way line over a level of several boxes has its ports on both of its
// boxes on one column. Its box at the top has no boxes beside its ports to
// follow, so it only knows the column from the first drawing of the layout:
// there the boxes are placed, so the column that clears the boxes the line
// passes is known. This file works out that column for each such line and the
// room each of its ports then keeps from the port before it, so the layout can
// be drawn again with boxes no wider than their ports (see computeClassLayout).
// ============================================================================

import type { ClassLayout } from './layout.js'
import { boxAt, isDown, labelWidth, LABEL_GAP, MIN_PORT_GAP, type AnchorRooms, type Side } from './ports.js'
import { boxesBetween } from './two-way-skip.js'
import type { ClassDiagram, ClassRelationship } from './types.js'

/** A port of a box side: the box, the line and the column it lies on. */
interface SidePort {
  box: string
  rel: ClassRelationship
  col: number
}

/** The ports of each side of each box, by `box|side`, in the order of their columns. */
function portsBySide(layout: ClassLayout, diagram: ClassDiagram): Map<string, SidePort[]> {
  const sides = new Map<string, SidePort[]>()
  for (const rel of diagram.relationships) {
    for (const [side, box, col] of endsOf(layout, rel)) sides.set(`${box}|${side}`, [...(sides.get(`${box}|${side}`) ?? []), { box, rel, col }])
  }
  for (const ports of sides.values()) ports.sort((a, b) => a.col - b.col)
  return sides
}

/** Side, box and column of each end of a line that has a column of its own there. */
function endsOf({ ports, levelOf }: ClassLayout, rel: ClassRelationship): [Side, string, number][] {
  const found: [Side, string, number | undefined][] = [
    [boxAt(rel, 'out', levelOf) === rel.from ? 'out' : 'in', rel.from, ports.fromX.get(rel)],
    [boxAt(rel, 'out', levelOf) === rel.to ? 'out' : 'in', rel.to, ports.toX.get(rel)],
  ]
  return found.filter((end): end is [Side, string, number] => end[2] !== undefined)
}

/** Two-way lines with an end on a side that holds follow ports, the lines of the crowded levels: inner lines (over fewer levels) first. */
function crowdedLines(layout: ClassLayout, diagram: ClassDiagram, sides: Map<string, SidePort[]>): ClassRelationship[] {
  const followSides = new Set([...sides].filter(([, ports]) => ports.some(port => layout.ports.follow.has(port.rel))).map(([key]) => key))
  const touches = (rel: ClassRelationship) => endsOf(layout, rel).some(([side, box]) => followSides.has(`${box}|${side}`))
  const length = (rel: ClassRelationship) => Math.abs(layout.levelOf.get(rel.from)! - layout.levelOf.get(rel.to)!)
  return diagram.relationships.filter(rel => layout.ports.twoWay.has(rel) && touches(rel)).sort((a, b) => length(a) - length(b))
}

/** Columns from the outermost port of a box to the first column a line passing it may use: the box's border and a blank column. */
const BESIDE_PORTS = 4

/**
 * The boxes a line passes that are in its way: those on the levels between
 * its ends that a chain of lines joins to one of its ends. Boxes of other
 * structures on the same levels stand beside it, not in its way.
 */
function boxesInWay(layout: ClassLayout, diagram: ClassDiagram, rel: ClassRelationship): string[] {
  const between = new Set(boxesBetween(rel, diagram, layout.levelOf))
  const reached = new Set<string>()
  const queue = [rel.from, rel.to]
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    for (const line of diagram.relationships.filter(other => other.from === id || other.to === id)) {
      const next = line.from === id ? line.to : line.from
      if (between.has(next) && !reached.has(next)) {
        reached.add(next)
        queue.push(next)
      }
    }
  }
  return [...reached]
}

/**
 * Column right of the boxes a line passes, with a blank column between. A box
 * that is an end of lines with a column already has no more than its ports
 * need: the first drawing widened it, so it cannot tell where it ends.
 */
function clearOfPassedBoxes(layout: ClassLayout, diagram: ClassDiagram, rel: ClassRelationship, columns: Map<ClassRelationship, number>): number {
  const portsOf = (id: string) => [...columns].filter(([line]) => line.from === id || line.to === id).map(([, col]) => col)
  const edge = (id: string) => (portsOf(id).length > 0 ? Math.max(...portsOf(id)) + BESIDE_PORTS : layout.placed.get(id)!.x + layout.placed.get(id)!.width + 1)
  return Math.max(0, ...boxesInWay(layout, diagram, rel).map(edge))
}

/** The lines that share a box, group by group: lines of separate structures do not share columns. */
function groupsOf(lines: ClassRelationship[]): ClassRelationship[][] {
  const groups: { boxes: Set<string>; lines: ClassRelationship[] }[] = []
  for (const rel of lines) {
    const merged = { boxes: new Set([rel.from, rel.to]), lines: [rel] }
    for (const group of groups.filter(other => other.boxes.has(rel.from) || other.boxes.has(rel.to))) {
      group.boxes.forEach(id => merged.boxes.add(id))
      merged.lines.push(...group.lines)
      groups.splice(groups.indexOf(group), 1)
    }
    groups.push(merged)
  }
  return groups.map(group => lines.filter(rel => group.lines.includes(rel)))
}

/** The column of the last follow port on the boxes of these lines, if any: the lines run right of it. */
function lastFollowColumn(layout: ClassLayout, group: ClassRelationship[], sides: Map<string, SidePort[]>): number | undefined {
  const boxes = new Set(group.flatMap(rel => [rel.from, rel.to]))
  const columns = [...sides.values()].flat().filter(port => boxes.has(port.box) && layout.ports.follow.has(port.rel)).map(port => port.col)
  return columns.length === 0 ? undefined : Math.max(...columns)
}

/** The column of each line, from the inner one outwards: right of the ports of the crowded level, of the boxes it passes and of the label of the line before it. */
function columnsOf(layout: ClassLayout, diagram: ClassDiagram, lines: ClassRelationship[], sides: Map<string, SidePort[]>): Map<ClassRelationship, number> {
  const columns = new Map<ClassRelationship, number>()
  for (const group of groupsOf(lines)) {
    const lastBeside = lastFollowColumn(layout, group, sides)
    if (lastBeside === undefined) continue
    let nearest = lastBeside + MIN_PORT_GAP
    for (const rel of group) {
      const col = Math.max(nearest, clearOfPassedBoxes(layout, diagram, rel, columns))
      columns.set(rel, col)
      nearest = col + labelWidth(rel) + LABEL_GAP
    }
  }
  return columns
}

/**
 * The room of the ports of lines over crowded levels: each keeps the columns
 * of `columnsOf` from the port before it on its side of its box. Empty where
 * no line has such an end.
 */
export function planAnchorRooms(layout: ClassLayout, diagram: ClassDiagram): AnchorRooms {
  const sides = portsBySide(layout, diagram)
  const lines = crowdedLines(layout, diagram, sides)
  if (lines.length === 0) return new Map()
  const columns = columnsOf(layout, diagram, lines, sides)
  const rooms = new Map<ClassRelationship, Map<string, number>>([...columns.keys()].map(rel => [rel, new Map()]))
  for (const ports of sides.values()) {
    const moved = ports.map(port => ({ ...port, col: columns.get(port.rel) ?? port.col })).sort((a, b) => a.col - b.col)
    moved.forEach(({ box, rel, col }, i) => {
      if (i > 0 && columns.has(rel)) rooms.get(rel)!.set(box, col - moved[i - 1]!.col)
    })
  }
  return rooms
}
