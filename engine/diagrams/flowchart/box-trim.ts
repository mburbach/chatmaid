// ============================================================================
// ASCII renderer — a box that another box has widened
//
// The columns (and rows) of the grid are shared by every box standing in
// them, so a box beside a wide one with many docks gets the lanes of those
// docks, though it uses none of them. The rules for what is drawn of a box:
//   1. A box is drawn without the lanes it does not use, at their outer
//      ends: it keeps the width its shape and its own docks need and stands
//      in the middle of its columns.
//   2. A box with an edge end on a side that runs along the trimmed axis (a
//      left or right dock when trimming its width) is not trimmed on that
//      axis: the line of such an end meets the border where the grid gives it.
//   3. A box in whose rows a note stands keeps its height: the rows the note
//      needs are rows of the box.
//   4. Boxes in the same columns are cut alike, by what all of them can
//      spare, and so are boxes in the same rows, so a column or a row of
//      boxes stays even.
//   5. The targets of a planned fan-out are cut on their own, as the plan
//      shapes them (see fan-out-plan.ts).
// The trims are worked out once the sizes are settled (see grid.ts).
// ============================================================================

import type { AsciiGraph, AsciiNode, Direction } from './graph-types.js'
import { Down, Left, Right, Up, gridCoordEquals } from './graph-types.js'
import { anchorRows } from './note-anchor.js'
import { blockDocks, SIDES } from './node-docks.js'

/** How much of each side of the box the grid gives it but its lanes leave unused, in characters. */
export interface BoxTrim {
  left: number
  right: number
  top: number
  bottom: number
}

const NO_TRIM: BoxTrim = { left: 0, right: 0, top: 0, bottom: 0 }

type Axis = 'x' | 'y'

/** The sides of a node that have an edge end on a dock. */
function dockedSides(graph: AsciiGraph, node: AsciiNode): Direction[] {
  return SIDES.filter(side => blockDocks(graph, node, side).some(cell => graph.docks.holders(node.name, cell).length > 0))
}

/**
 * The lines of the axis that docks of the node lie on, and their partners:
 * the other fine line of the block has the room of a used one, so the middle
 * of the box stays in the middle (see grid-dock-sizes.ts).
 */
function usedLines(graph: AsciiGraph, node: AsciiNode, axis: Axis): Set<number> {
  const fine = axis === 'x' ? graph.fineLines.columns : graph.fineLines.rows
  const lines = new Set<number>()
  for (const side of SIDES) {
    for (const cell of blockDocks(graph, node, side)) {
      if (graph.docks.holders(node.name, cell).length === 0) continue
      lines.add(cell[axis])
      const partner = fine.partnerOf(cell[axis])
      if (partner !== undefined) lines.add(partner)
    }
  }
  return lines
}

/**
 * The size of the unused fine lines (see fine-lines.ts) in a row at one end of the block:
 * `offsets` run from the border towards the middle.
 */
function unusedRun(sizes: Map<number, number>, start: number, offsets: number[], used: Set<number>): number {
  let total = 0
  for (const offset of offsets) {
    if (used.has(start + offset)) break
    total += sizes.get(start + offset) ?? 0
  }
  return total
}

/** Trim along one axis: the unused lanes at the start and at the end of the block. */
function trimAxis(graph: AsciiGraph, node: AsciiNode, axis: Axis): [number, number] {
  const sizes = axis === 'x' ? graph.columnWidth : graph.rowHeight
  const start = node.gridCoord![axis]
  const { middle, last } = graph.block
  const used = usedLines(graph, node, axis)
  const before = Array.from({ length: middle - 1 }, (_, i) => i + 1)
  const after = Array.from({ length: last - 1 - middle }, (_, i) => last - 1 - i)
  return [unusedRun(sizes, start, before, used), unusedRun(sizes, start, after, used)]
}

/** The grid rows that a note stands in (see note-layout.ts). */
function noteRowsOf(graph: AsciiGraph): Set<number> {
  return new Set(graph.noteStacks.flatMap(stack => anchorRows(graph, stack.anchor)))
}

/** Whether a note stands in the rows of the box. */
function hasNotesBeside(graph: AsciiGraph, node: AsciiNode, noteRows: Set<number>): boolean {
  const first = node.gridCoord!.y
  return Array.from({ length: graph.block.size }, (_, i) => first + i).some(row => noteRows.has(row))
}

/** What of its own box a node could do without, whatever the boxes beside it do. */
function ownTrim(graph: AsciiGraph, node: AsciiNode, noteRows: Set<number>): BoxTrim {
  const sides = dockedSides(graph, node)
  const touches = (...candidates: Direction[]) => sides.some(side => candidates.some(c => gridCoordEquals(side, c)))
  const [left, right] = touches(Left, Right) ? [0, 0] : trimAxis(graph, node, 'x')
  const [top, bottom] = touches(Up, Down) || hasNotesBeside(graph, node, noteRows) ? [0, 0] : trimAxis(graph, node, 'y')
  return { left, right, top, bottom }
}

/** The targets of a planned fan-out (see fan-out-plan.ts): they are trimmed on their own, as the plan shapes them. */
function isFanOutTarget(graph: AsciiGraph, node: AsciiNode): boolean {
  return graph.edges.some(edge => edge.fanOut !== undefined && edge.to === node)
}

/** The least `side` trim among the boxes of each group, which are the boxes that start at the same line of the axis. */
function leastBySide(own: Map<AsciiNode, BoxTrim>, nodes: AsciiNode[], axis: Axis, side: keyof BoxTrim): Map<number, number> {
  const least = new Map<number, number>()
  for (const node of nodes) {
    const line = node.gridCoord![axis]
    least.set(line, Math.min(least.get(line) ?? Infinity, own.get(node)![side]))
  }
  return least
}

/**
 * The trim of the boxes that stand in the same columns (same x) or the same rows (same y): all of
 * them are cut by what the one that needs the most room can spare, so boxes that share columns stay
 * equally wide and boxes that share rows equally high. Boxes that overlap a column only in part
 * are separate groups.
 */
function sharedTrims(own: Map<AsciiNode, BoxTrim>, nodes: AsciiNode[]): Map<AsciiNode, BoxTrim> {
  const left = leastBySide(own, nodes, 'x', 'left')
  const right = leastBySide(own, nodes, 'x', 'right')
  const top = leastBySide(own, nodes, 'y', 'top')
  const bottom = leastBySide(own, nodes, 'y', 'bottom')
  return new Map(nodes.map(node => {
    const { x, y } = node.gridCoord!
    return [node, { left: left.get(x)!, right: right.get(x)!, top: top.get(y)!, bottom: bottom.get(y)! }]
  }))
}

/** The trim of every placed box. Call it once the sizes of the grid are settled. */
export function computeBoxTrims(graph: AsciiGraph): Map<AsciiNode, BoxTrim> {
  const noteRows = noteRowsOf(graph)
  const placed = graph.nodes.filter(node => node.gridCoord)
  const own = new Map(placed.map(node => [node, ownTrim(graph, node, noteRows)]))
  const regular = placed.filter(node => !isFanOutTarget(graph, node))
  return new Map([...own, ...sharedTrims(own, regular)])
}

/** What of the box the grid gives a node is drawn without. */
export function boxTrim(graph: AsciiGraph, node: AsciiNode): BoxTrim {
  return graph.boxTrims.get(node) ?? NO_TRIM
}
