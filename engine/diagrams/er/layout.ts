// ============================================================================
// ER diagrams — layout
//
// Entities are placed in rows, one connected component after the other.
// Layout happens in three steps:
//
//   1. placeInRows: row and x of every box (this file)
//   2. planRoutes:  detour columns, attachment points and the order of the
//                   horizontal pieces in each gap (routes.ts)
//   3. placeRowsVertically: y of every row, each gap between two rows as
//                   tall as its horizontal pieces need (this file)
//
// "Gap r" is the space below row r. From top to bottom it holds two rows for
// the crow's feet below row r, one row ("lane") per horizontal piece, and
// two rows for the crow's feet above row r + 1.
// ============================================================================

import type { ErDiagram, ErEntity, ErRelationship } from './types.js'
import { splitLines } from '../../core/multiline-draw.js'
import { buildEntitySections, boxSize, widenSections } from './boxes.js'
import { loopRoom, padSections } from '../../core/self-loops.js'
import { splitSelfRelationships, type BoxLoops } from './self-loops.js'
import { planPairRows, type PairRows } from './neighbor-pairs.js'

export interface PlacedEntity {
  entity: ErEntity
  sections: string[][]
  x: number
  y: number
  width: number
  height: number
  /** Relationships of the entity to itself and the room they take right of the box. */
  loops?: BoxLoops
}

export interface ErLayout {
  diagram: ErDiagram
  placed: Map<string, PlacedEntity>
  /** Entity ids per row, left to right. */
  rows: string[][]
  rowOf: Map<string, number>
  /** Rows that end a connected component. */
  lastRowOfComponent: Set<number>
  /** Position of each relationship in the diagram, for stable tie-breaks. */
  relIndex: Map<ErRelationship, number>
  /** Relationships between boxes in different rows. */
  vertical: ErRelationship[]
  /**
   * Relationships between two boxes of the same row with another box between
   * them ("jumps"). They leave both boxes at the bottom and run in the gap
   * below the row.
   */
  jumps: ErRelationship[]
  /** Line row (from the top of the left box) of each relationship in a pair of neighbors with several. */
  pairRows: PairRows
}

/** A layout after step 3: every box has its y. */
export interface PlacedLayout extends ErLayout {
  /** Top edge of each row and height of its tallest box. */
  rowY: number[]
  rowH: number[]
}

/** Vertical gap between disconnected components. */
const COMPONENT_GAP = 6
/** A gap between two rows has at least this many lanes. */
const MIN_LANES = 2

// ============================================================================
// Connected Component Detection
// ============================================================================

/** Undirected adjacency list: relationships count as edges both ways. */
function buildNeighbors(diagram: ErDiagram): Map<string, Set<string>> {
  const neighbors = new Map<string, Set<string>>()
  for (const ent of diagram.entities) {
    neighbors.set(ent.id, new Set())
  }
  for (const rel of diagram.relationships) {
    neighbors.get(rel.entity1)?.add(rel.entity2)
    neighbors.get(rel.entity2)?.add(rel.entity1)
  }
  return neighbors
}

/** Add every entity reachable from startId to the component (iterative DFS). */
function collectComponent(
  startId: string,
  neighbors: Map<string, Set<string>>,
  visited: Set<string>,
  component: Set<string>,
): void {
  const stack = [startId]
  while (stack.length > 0) {
    const nodeId = stack.pop()!
    if (visited.has(nodeId)) continue

    visited.add(nodeId)
    component.add(nodeId)

    for (const neighbor of neighbors.get(nodeId) ?? []) {
      if (!visited.has(neighbor)) {
        stack.push(neighbor)
      }
    }
  }
}

/**
 * Find connected components in the ER diagram using DFS.
 * Treats relationships as undirected edges for connectivity.
 *
 * Returns an array of entity ID sets, one per connected component.
 */
function findConnectedComponents(diagram: ErDiagram): Set<string>[] {
  const visited = new Set<string>()
  const components: Set<string>[] = []
  const neighbors = buildNeighbors(diagram)

  for (const ent of diagram.entities) {
    if (!visited.has(ent.id)) {
      const component = new Set<string>()
      collectComponent(ent.id, neighbors, visited, component)
      if (component.size > 0) {
        components.push(component)
      }
    }
  }

  return components
}

// ============================================================================
// Step 1: rows and x
// ============================================================================

/** Rows and boxes while the components are placed. */
interface RowPlacement {
  placed: Map<string, PlacedEntity>
  rowOf: Map<string, number>
  rows: string[][]
  lastRowOfComponent: Set<number>
}

/**
 * Place every box in a row and give it its x. y stays 0 until step 3. A box
 * is at least as wide as `minWidths` says (see widths.ts).
 */
export function placeInRows(fullDiagram: ErDiagram, minWidths: Map<string, number> = new Map()): ErLayout {
  const { routed: diagram, loops } = splitSelfRelationships(fullDiagram)
  // Room for two crow's feet (2 characters each), some line and the longest
  // label.
  const longestLabel = Math.max(0, ...diagram.relationships.flatMap(r => splitLines(r.label ?? '').map(l => l.length)))
  const hGap = Math.max(10, longestLabel + 4)  // horizontal gap between entity boxes

  const state: RowPlacement = { placed: new Map(), rowOf: new Map(), rows: [], lastRowOfComponent: new Set() }
  for (const component of findConnectedComponents(diagram)) {
    placeComponent(state, diagram.entities.filter(e => component.has(e.id)), hGap, loops, minWidths)
  }

  const { placed, rowOf, rows, lastRowOfComponent } = state
  const { vertical, jumps } = classifyRelationships(diagram, state)
  const relIndex = new Map(diagram.relationships.map((rel, i) => [rel, i]))
  makeRoomBesideLoops(state, diagram)
  const pairRows = planPairRows(diagram.relationships.filter(rel => areNeighbors(rows, rowOf, rel)), placed)
  return { diagram, placed, rows, rowOf, lastRowOfComponent, relIndex, vertical, jumps, pairRows }
}

/** Lay out the entities of one component horizontally, wrapping into new rows. */
function placeComponent(
  state: RowPlacement,
  componentEntities: ErEntity[],
  hGap: number,
  loops: Map<string, BoxLoops>,
  minWidths: Map<string, number>,
): void {
  const { placed, rowOf, rows } = state
  // Use sqrt-based row limit for larger components
  const maxPerRow = Math.max(2, Math.ceil(Math.sqrt(componentEntities.length)))

  let currentX = 0
  let colCount = 0
  rows.push([])

  for (const ent of componentEntities) {
    if (colCount >= maxPerRow) {
      // Wrap to next row within this component
      rows.push([])
      currentX = 0
      colCount = 0
    }

    const boxLoops = loops.get(ent.id)
    const natural = buildEntitySections(ent)
    const padded = boxLoops ? padSections(natural, boxLoops.plan.height) : natural
    const sections = widenSections(padded, minWidths.get(ent.id) ?? 0)
    const { width, height } = boxSize(sections)
    placed.set(ent.id, { entity: ent, sections, x: currentX, y: 0, width, height, loops: boxLoops })
    rowOf.set(ent.id, rows.length - 1)
    rows[rows.length - 1]!.push(ent.id)

    currentX += width + Math.max(hGap, loopRoom(boxLoops?.plan))
    colCount++
  }
  state.lastRowOfComponent.add(rows.length - 1)
}

/** Split the relationships into vertical ones and jumps. */
function classifyRelationships(diagram: ErDiagram, { placed, rowOf, rows }: RowPlacement) {
  // Vertical means: the boxes lie in different rows.
  const both = (rel: ErRelationship) => placed.has(rel.entity1) && placed.has(rel.entity2)
  const vertical = diagram.relationships.filter(rel => both(rel) && rowOf.get(rel.entity1) !== rowOf.get(rel.entity2))
  // Jumps over boxes of the same row.
  const posInRow = (id: string) => rows[rowOf.get(id)!]!.indexOf(id)
  const jumps = diagram.relationships.filter(rel =>
    both(rel) &&
    rowOf.get(rel.entity1) === rowOf.get(rel.entity2) &&
    Math.abs(posInRow(rel.entity1) - posInRow(rel.entity2)) > 1)
  return { vertical, jumps }
}

/**
 * A relationship to a neighbor leaves the right wall of a box with loops
 * below them, so that row must exist in both boxes: they grow by blank rows.
 */
function makeRoomBesideLoops({ placed, rowOf, rows }: RowPlacement, diagram: ErDiagram): void {
  for (const rel of diagram.relationships) {
    const a = placed.get(rel.entity1)
    const b = placed.get(rel.entity2)
    if (!a || !b || !areNeighbors(rows, rowOf, rel)) continue
    const [left, right] = a.x < b.x ? [a, b] : [b, a]
    if (!left.loops) continue
    for (const box of [left, right]) growTo(box, left.loops.plan.height + 1)
  }
}

function areNeighbors(rows: string[][], rowOf: Map<string, number>, rel: ErRelationship): boolean {
  const row = rowOf.get(rel.entity1)
  if (row === undefined || row !== rowOf.get(rel.entity2)) return false
  return Math.abs(rows[row]!.indexOf(rel.entity1) - rows[row]!.indexOf(rel.entity2)) === 1
}

function growTo(box: PlacedEntity, height: number): void {
  box.sections = padSections(box.sections, height)
  box.height = boxSize(box.sections).height
}

// ============================================================================
// Helpers on a layout
// ============================================================================

export const centerX = (p: PlacedEntity) => p.x + Math.floor(p.width / 2)

export const rowOfBox = (layout: ErLayout, p: PlacedEntity) => layout.rowOf.get(p.entity.id)!

/** Upper and lower row of a relationship. */
export function rowSpan(layout: ErLayout, rel: ErRelationship): [number, number] {
  const r1 = layout.rowOf.get(rel.entity1)!
  const r2 = layout.rowOf.get(rel.entity2)!
  return [Math.min(r1, r2), Math.max(r1, r2)]
}

/** The two boxes of a vertical relationship, upper one first. */
export function upperAndLower(layout: ErLayout, rel: ErRelationship): readonly [PlacedEntity, PlacedEntity] {
  const e1 = layout.placed.get(rel.entity1)!
  const e2 = layout.placed.get(rel.entity2)!
  return rowOfBox(layout, e1) < rowOfBox(layout, e2) ? [e1, e2] : [e2, e1]
}

export const isJump = (layout: ErLayout, rel: ErRelationship) => layout.jumps.includes(rel)

/** First row of gap r: right below the tallest box of row r (no. 18). */
export const gapTop = (layout: PlacedLayout, r: number) => layout.rowY[r]! + layout.rowH[r]!

/** y of the lane with this index in gap r, below the two rows of crow's feet. */
export const laneY = (layout: PlacedLayout, r: number, lane: number) => gapTop(layout, r) + 2 + lane

/** Extra lanes below the jumps of row r for their multi-line labels (no. 21). */
function jumpLabelRows(layout: ErLayout, r: number): number {
  return Math.max(0, ...layout.jumps
    .filter(rel => layout.rowOf.get(rel.entity1) === r)
    .map(rel => splitLines(rel.label ?? '').length - 1))
}

// ============================================================================
// Step 3: y
// ============================================================================

/**
 * Give every row its y. Gap r gets two rows of crow's feet
 * at the top and the bottom and between them one lane per horizontal piece,
 * at least MIN_LANES. Below the last row of a component only jumps lie: two
 * rows of crow's feet, their lanes and one row for the label, at least
 * COMPONENT_GAP.
 */
export function placeRowsVertically(layout: ErLayout, gapLanes: Map<number, ErRelationship[]>): PlacedLayout {
  const rowY: number[] = []
  const rowH: number[] = []
  let currentY = 0
  for (let r = 0; r < layout.rows.length; r++) {
    const h = Math.max(...layout.rows[r]!.map(id => layout.placed.get(id)!.height))
    rowY[r] = currentY
    rowH[r] = h
    for (const id of layout.rows[r]!) layout.placed.get(id)!.y = currentY
    const lanes = Math.max(MIN_LANES, gapLanes.get(r)?.length ?? 0) + jumpLabelRows(layout, r)
    const lastGap = gapLanes.has(r) ? Math.max(COMPONENT_GAP, lanes + 4) : COMPONENT_GAP
    currentY += h + (layout.lastRowOfComponent.has(r) ? lastGap : lanes + 4)
  }
  return { ...layout, rowY, rowH }
}

/** Width and height of the canvas: all boxes, detour columns and jumps, plus a margin. */
export function canvasSize(
  layout: PlacedLayout,
  detours: Map<ErRelationship, number>,
  gapLanes: Map<number, ErRelationship[]>,
): { width: number; height: number } {
  let width = 0
  let height = 0
  for (const p of layout.placed.values()) {
    width = Math.max(width, p.x + p.width)
    height = Math.max(height, p.y + p.height)
  }
  for (const col of detours.values()) width = Math.max(width, col + 1)
  for (const p of layout.placed.values()) width = Math.max(width, p.x + p.width + (p.loops?.plan.extent ?? 0))
  for (const rel of layout.jumps) {
    const r = layout.rowOf.get(rel.entity1)!
    height = Math.max(height, laneY(layout, r, gapLanes.get(r)!.length) + 1 + jumpLabelRows(layout, r))
  }
  return { width: width + 4, height: height + 2 }
}
