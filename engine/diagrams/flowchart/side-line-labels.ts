// ============================================================================
// ASCII renderer — room for labels on the lines of a box side
//
// A box side carries a line on the middle and on each fine line beside it
// (see node-docks.ts). A label stays on its own line, also on
// a line beside the middle, but that line's column does not grow for it:
// columns are global, and every box on them would grow too. Instead:
// - across the lines: the block grows just so much that a label centred on
//   its line keeps a blank from the next used line and stays within the box;
// - along the lines: labels of neighbouring lines that would touch each other
//   get room to stand one after the other, and draw-labels.ts staggers them.
// Runs after the docks got their room (see grid-dock-sizes.ts), so the
// lines stand where they are drawn.
// ============================================================================

import type { AsciiEdge, AsciiGraph, GridCoord } from './graph-types.js'
import { gridToDrawingCoord } from './grid-coords.js'
import type { SizeRequests } from './grid-size-requests.js'
import { centredTextCells, LABEL_GAP_IN_ROW } from './draw-labels.js'

/** The axis across the lines: x for vertical lines, y for horizontal ones. */
type Axis = 'x' | 'y'

/** A span of drawing cells, both ends included. */
interface Span { lo: number; hi: number }

/**
 * The lines of a block along one axis: the fine line next to the border
 * before the middle, the middle, and the fine line next to the border after it.
 */
interface BlockLines {
  before: number
  middle: number
  after: number
}

/** A label that stands on one of the three lines of a block. */
interface LineLabel {
  edge: AsciiEdge
  axis: Axis
  line: number
  block: BlockLines
  /** The label's grid segment along its line. */
  from: number
  to: number
}

/**
 * Cells draw-labels.ts may move a label along its rows so that no line runs
 * through a blank of its text (see offTheBlanks): the room beside it reserves
 * that cell too.
 */
const SHIFT = 1

/** The blanks a label keeps from the used lines of its block: the shift counts for a text with a blank on a vertical line only (it moves along its rows, see SHIFT). */
function gapAlong(label: LineLabel): number {
  return label.axis === 'x' && label.edge.text.includes(' ') ? AIR + SHIFT : AIR
}

/** Rows and columns a label needs beside the text: one blank to the next line or label. */
const AIR = 1

/**
 * Rows or columns a stack of staggered labels needs on its line besides the
 * labels and the blanks between them: the label keeps two cells off each end
 * of its line (the corner and the arrowhead, see `inside` in draw-labels.ts),
 * and one more blank closes the stack.
 */
const ENDS = 5

/** Give the labels on the lines of a box side their room (see top of file). */
export function requestSideLineLabels(graph: AsciiGraph, requests: SizeRequests): void {
  const labels = lineLabels(graph)
  for (const label of labels) keepClearOfNeighbours(graph, requests, label)
  for (const group of touchingGroups(requests, labels)) makeRoomToStagger(graph, requests, group)
}

/**
 * The columns of the blocks that carry a label on one of their vertical
 * lines. A label widens them beyond the lanes of their docks (see top of file).
 */
export function columnsWidenedByLabels(graph: AsciiGraph): Set<number> {
  return new Set(lineLabels(graph).filter(label => label.axis === 'x').flatMap(label => linesOf(label.block)))
}

/** The labels whose segment runs on a line of a block. */
function lineLabels(graph: AsciiGraph): LineLabel[] {
  return graph.edges.flatMap(edge => {
    if (edge.text.length === 0 || edge.labelLine.length !== 2) return []
    const [a, b] = edge.labelLine as [GridCoord, GridCoord]
    if (a.x !== b.x && a.y !== b.y) return []
    const axis: Axis = a.x === b.x ? 'x' : 'y'
    const along = other(axis)
    const block = blockOf(graph, axis, a[axis])
    if (!block) return []
    return [{ edge, axis, line: a[axis], block, from: Math.min(a[along], b[along]), to: Math.max(a[along], b[along]) }]
  })
}

function other(axis: Axis): Axis {
  return axis === 'x' ? 'y' : 'x'
}

/** The fine lines of the axis: columns for x, rows for y. */
function fineLinesOf(graph: AsciiGraph, axis: Axis) {
  return axis === 'x' ? graph.fineLines.columns : graph.fineLines.rows
}

/** The lines of the block if `line` is one of them: a fine line or the middle between two. */
function blockOf(graph: AsciiGraph, axis: Axis, line: number): BlockLines | undefined {
  const lines = fineLinesOf(graph, axis)
  const kind = lines.kindOf(line)
  const middle = kind === undefined ? line : (line + lines.partnerOf(line)!) / 2
  const isMiddle = lines.kindOf(middle - 1) === 'before' && lines.kindOf(middle + 1) === 'after'
  if (!isMiddle) return undefined
  const reach = graph.block.middle - 1
  return { before: middle - reach, middle, after: middle + reach }
}

/** The lines of a block, from its first fine line to its last. */
function linesOf(block: BlockLines): number[] {
  return Array.from({ length: block.after - block.before + 1 }, (_, i) => block.before + i)
}

/** The line that stands as far beyond the middle as `line` stands before it, or the other way round. */
function mirrored(block: BlockLines, line: number): number {
  return 2 * block.middle - line
}

/** Where a grid line is drawn along the axis. */
function position(requests: SizeRequests, axis: Axis, line: number): number {
  return gridToDrawingCoord(requests.view(), axis === 'x' ? { x: line, y: 0 } : { x: 0, y: line })[axis]
}

/** The text cells of the label centred on its line at `centre`, along the line at 0 (see draw-labels.ts). */
function textSpan(label: LineLabel, axis: Axis, centre: number): Span {
  const at = label.axis === 'x' ? { x: centre, y: 0 } : { x: 0, y: centre }
  const cells = centredTextCells(label.edge.text, at.x, at.y).map(c => c[axis])
  return { lo: Math.min(...cells), hi: Math.max(...cells) }
}

/** The cells the label's text covers across its line. */
function textAcross(requests: SizeRequests, label: LineLabel): Span {
  return textSpan(label, label.axis, position(requests, label.axis, label.line))
}

/** The cells the label's text needs along its line. */
function textAlong(label: LineLabel): number {
  const span = textSpan(label, other(label.axis), 0)
  return span.hi - span.lo + 1
}

/** Whether the spans come closer than `gap` blanks. */
function touch(a: Span, b: Span, gap = AIR): boolean {
  return a.lo - gap <= b.hi && b.lo <= a.hi + gap
}

/**
 * Blanks two labels need between them to stand level: side by side in a row
 * as draw-labels.ts keeps them apart, one above the other a blank row.
 */
function levelGap(axis: Axis): number {
  return axis === 'x' ? LABEL_GAP_IN_ROW : AIR
}

/** Whether two grid ranges along a line share more than a point. */
function share(a: { from: number; to: number }, b: { from: number; to: number }): boolean {
  return Math.min(a.to, b.to) > Math.max(a.from, b.from)
}

/** Whether another edge runs on `line` along the label's segment. */
function usedBeside(graph: AsciiGraph, label: LineLabel, line: number): boolean {
  const along = other(label.axis)
  return graph.edges.some(edge => edge !== label.edge && edge.path.slice(1).some((p, i) => {
    const q = edge.path[i]!
    return p[label.axis] === line && q[label.axis] === line
      && share(label, { from: Math.min(p[along], q[along]), to: Math.max(p[along], q[along]) })
  }))
}

/**
 * Grow the block until the label stays within the box, at most up to the
 * column of its walls, and keeps a blank from the other used lines of its
 * block: the two lines beside the middle alike for room to the walls, so the
 * box keeps its middle, then the middle line for room between the lines. A
 * label that ran past a wall would reach into the gap beside the box, where
 * other lines run, or out of the picture.
 */
function keepClearOfNeighbours(graph: AsciiGraph, requests: SizeRequests, label: LineLabel): void {
  const { before, after } = label.block
  const neighbours = linesOf(label.block).filter(line => line !== label.line && usedBeside(graph, label, line))
  const at = (line: number) => position(requests, label.axis, line)
  const crossed = () => neighbours.some(line => touch(textAcross(requests, label), { lo: at(line), hi: at(line) }, gapAlong(label)))
  const outside = () => {
    const text = textAcross(requests, label)
    return text.lo < at(before - 1) || text.hi > at(after + 1)
  }
  const size = textAcross(requests, label)
  // A step moves a line by half a character from its neighbour at least, and every line of the block may need it
  const limit = 2 * linesOf(label.block).length * (size.hi - size.lo + 2 * AIR + 1)
  for (let step = 0; step < limit; step++) {
    // Room to the border first: it moves the lines beside the middle apart too
    if (outside()) for (const line of [before, after]) growLine(requests, label.axis, line, 1)
    else if (crossed()) growBetween(requests, label, neighbours)
    else return
  }
}

/**
 * Move the label's line away from the used lines it touches: grow the middle
 * if it lies between them, else the touched line and its mirror (the box keeps its middle).
 */
function growBetween(requests: SizeRequests, label: LineLabel, neighbours: number[]): void {
  const at = (line: number) => position(requests, label.axis, line)
  const touched = neighbours.find(line => touch(textAcross(requests, label), { lo: at(line), hi: at(line) }, gapAlong(label)))!
  const { middle } = label.block
  const between = Math.min(label.line, touched) <= middle && middle <= Math.max(label.line, touched)
  for (const line of new Set(between ? [middle] : [touched, mirrored(label.block, touched)])) growLine(requests, label.axis, line, 1)
}

/** Make the line wider (columns) or higher (rows) by `by`. */
function growLine(requests: SizeRequests, axis: Axis, line: number, by: number): void {
  const size = axis === 'x' ? requests.width(line) : requests.height(line)
  requests.request(axis, line, size + by, 'side-label')
}

/**
 * The labels of one block whose segments overlap and whose texts would come
 * too close if they stood level (see levelGap), each group with at least two
 * labels.
 */
function touchingGroups(requests: SizeRequests, labels: LineLabel[]): LineLabel[][] {
  const tooClose = (a: LineLabel, b: LineLabel) => sameBlock(a, b) && share(a, b)
    && touch(textAcross(requests, a), textAcross(requests, b), levelGap(a.axis))
  let groups: LineLabel[][] = []
  for (const label of labels) {
    // A label that comes too close to several groups joins them into one
    const near = groups.filter(group => group.some(other => tooClose(other, label)))
    groups = [...groups.filter(group => !near.includes(group)), [...near.flat(), label]]
  }
  return groups.filter(group => group.length > 1)
}

function sameBlock(a: LineLabel, b: LineLabel): boolean {
  return a.axis === b.axis && a.block.middle === b.block.middle
}

/**
 * Lengthen the segments of the group so that the labels fit one after the
 * other, a blank between them, clear of the corner and the arrowhead. The
 * room goes to a main line inside the segment that no box lies on (see gapLine).
 */
function makeRoomToStagger(graph: AsciiGraph, requests: SizeRequests, group: LineLabel[]): void {
  const needed = group.reduce((sum, label) => sum + textAlong(label) + AIR, 0) + ENDS
  for (const label of group) {
    const along = other(label.axis)
    const length = position(requests, along, label.to) - position(requests, along, label.from)
    const gap = gapLine(graph, label)
    if (gap !== undefined && length < needed) growLine(requests, along, gap, needed - length)
  }
}

/**
 * The middle one of the main lines strictly inside the label's segment that
 * no box lies on: lines are global, and a line through a box would stretch
 * it. None if every such line runs through a box.
 */
function gapLine(graph: AsciiGraph, label: LineLabel): number | undefined {
  const along = other(label.axis)
  const lines = fineLinesOf(graph, along)
  const throughBox = (line: number) => graph.nodes.some(node => {
    const start = node.gridCoord![along]
    return line >= start && line <= start + graph.block.last
  })
  const inside: number[] = []
  for (let line = label.from + 1; line < label.to; line++) {
    if (lines.kindOf(line) === undefined && !throughBox(line) && graph.frames.lineAt(along, line)?.role !== 'frame') inside.push(line)
  }
  return inside[Math.floor((inside.length - 1) / 2)]
}
