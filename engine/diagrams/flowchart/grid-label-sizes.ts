// ============================================================================
// ASCII renderer — labels of edges: their line and their room
//
// Picks the segment of an edge path that carries its label and asks for the
// room the label needs in its column (see grid-size-requests.ts). The choice
// reads the room that the requests of the edges before it and of the boxes
// have given so far.
// ============================================================================

import { isAgainstFlow, isBarEnd, reverseEnds } from './edge-ends.js'
import type { GridCoord, AsciiEdge, AsciiGraph, AsciiNode } from './graph-types.js'
import type { SizeRequests } from './grid-size-requests.js'
import { placeLoopLabel } from './self-loop-sizes.js'
import { maxLineWidth, splitLines, wrapLabel } from '../../core/multiline-draw.js'
import { gridToDrawingCoord } from './grid-coords.js'
import { isBarBundled } from './compact-state.js'
import { DOCK_LANE } from './grid-dock-sizes.js'
import { maxBoxWidths } from './node-docks.js'

/**
 * Choose the segment of an edge's path that carries its label, set edge.labelLine
 * to it and ask for the room the label needs there. Prefers vertical segments for
 * TD/BT graphs and horizontal for LR/RL to avoid label collisions when multiple
 * edges share initial segments. Falls back to the widest segment if none are suitable.
 */
export function placeLabel(
  graph: AsciiGraph, requests: SizeRequests, edge: AsciiEdge, nodeBorders: Map<number, number>, limits: LabelWidthLimits,
): void {
  if (edge.text.length === 0 || placeLoopLabel(graph, requests, edge)) return

  const stretches = labelStretches(edge, collectLabelSegments(requests, edge))
  const segments = withoutOverGrowth(limits, stretches, maxLineWidth(edge.text))

  if (labelOnDetourSide(graph, requests, edge, segments, nodeBorders)) return

  const taken = graph.edges.filter(e => e !== edge && e.labelLine.length === 2).map(e => e.labelLine as [GridCoord, GridCoord])
  const isFree = (s: LabelSegment) => !nodeBorders.has(labelColumn(graph, s.line)) && !taken.some(t => overlaps(t, s.line))
  const largestLine = pickLabelLine(edge, segments, maxLineWidth(edge.text), isFree)
  const lenLabel = breakToFitBoxes(limits, edge, largestLine)

  // Ensure column at midpoint is wide enough for the label
  const needed = labelRoom(edge, largestLine, lenLabel)
  // A horizontal line that is long enough already (a bend across boxes) needs no column wider for its label
  if (isHorizontal(largestLine) && isBetweenBars(graph, edge)) {
    requestRoomBetweenBars(requests, largestLine, lenLabel)
  } else if (!isHorizontal(largestLine) || !paddedLabelFits(requests, largestLine, lenLabel)) {
    requestLabelColumn(graph, requests, labelColumn(graph, largestLine), needed, nodeBorders)
  }

  requestLabelRows(graph, requests, largestLine, edge)

  edge.labelLine = [largestLine[0], largestLine[1]]
}

/** Cells a box needs beside the text of a label it widens: a blank and a wall on each side. */
const WALL_CELLS = 4

/**
 * For every column of the grid the widest the boxes there may grow for labels
 * (see maxBoxWidths). A label on
 * a vertical segment runs in the columns of the boxes: their block lines carry
 * it (see side-line-labels.ts), and all boxes of a column grow together, so the
 * narrowest limit counts. Columns without a box have no entry.
 */
export interface LabelWidthLimits {
  /** The widest the boxes in a column may grow. */
  widest: Map<number, number>
  /** The first column of the block of the boxes in a column: columns with the same one belong to the same boxes. */
  blockStart: Map<number, number>
  /** For the middle column of boxes: what the rest of the box takes beside a label on its line. Other columns have no entry (see WALL_CELLS). */
  wall: Map<number, number>
}

/** The label limits of the columns of a graph, worked out once the edges are routed. */
export function labelWidthLimits(graph: AsciiGraph): LabelWidthLimits {
  const limits: LabelWidthLimits = { widest: new Map(), blockStart: new Map(), wall: middleWalls(graph) }
  for (const [node, width] of maxBoxWidths(graph)) {
    for (let x = node.gridCoord!.x; x <= node.gridCoord!.x + graph.block.last; x++) {
      limits.widest.set(x, Math.min(limits.widest.get(x) ?? Infinity, width - 2 * centreDistance(graph, node, x)))
      limits.blockStart.set(x, node.gridCoord!.x)
    }
  }
  return limits
}

/**
 * For the middle column of every box the room the box needs beside a label on
 * the line there: the settled widths of its first and last column (a diamond
 * has wide ones, a stadium narrow ones), a lane for each used fine line between
 * them and 2 for the blank beside the text. Boxes that share a middle column
 * grow together, so the largest counts. The columns are settled by then (see
 * requestRoomForLines): the boxes asked for theirs before the routing.
 */
function middleWalls(graph: AsciiGraph): Map<number, number> {
  const lanes = new Set(graph.fineLines.columns.usedLines().flatMap(({ line, partner }) => [line, partner]))
  const walls = new Map<number, number>()
  for (const node of graph.nodes) {
    const first = node.gridCoord!.x
    const last = first + graph.block.last
    const middle = first + graph.block.middle
    let wall = (graph.columnWidth.get(first) ?? 0) + (graph.columnWidth.get(last) ?? 0) + 2
    for (let x = first + 1; x < last; x++) if (x !== middle && lanes.has(x)) wall += DOCK_LANE
    walls.set(middle, Math.max(walls.get(middle) ?? 0, wall))
  }
  return walls
}

/**
 * How far a block line stands from the middle of its box, roughly: a label
 * centred on a line beside the middle makes the box wider on both sides
 * (see side-line-labels.ts), by twice that distance. The lines beside the
 * middle stand a lane apart; the first one is a lane and the rest of its own
 * width from the middle, fitted at +2 against measured box widths (the sum of
 * the lane widths and the cells between them was one cell short).
 */
function centreDistance(graph: AsciiGraph, node: AsciiNode, column: number): number {
  const offset = Math.abs(column - (node.gridCoord!.x + graph.block.middle))
  return offset === 0 || column <= node.gridCoord!.x || column >= node.gridCoord!.x + graph.block.last ? 0 : DOCK_LANE * offset + 2
}

/**
 * The widest label the segment carries without widening a box past its limit.
 * A vertical segment runs on a line of the boxes in its column. A horizontal
 * one with both ends in the columns of the same boxes (it leaves the middle of a box
 * and turns at its wall) is as long as the boxes are wide: it holds the label
 * with its padding in half of the width the boxes may grow to.
 */
function widthLimitOn({ widest, blockStart, wall }: LabelWidthLimits, line: [GridCoord, GridCoord]): number {
  if (line[0].x === line[1].x) return (widest.get(line[0].x) ?? Infinity) - (wall.get(line[0].x) ?? WALL_CELLS)
  const [left, right] = [Math.min(line[0].x, line[1].x), Math.max(line[0].x, line[1].x)]
  if (blockStart.get(left) === undefined || blockStart.get(left) !== blockStart.get(right)) return Infinity
  return Math.floor(Math.min(widest.get(left)!, widest.get(right)!) / 2) - (LINE_LABEL_PADDING + 2)
}

/**
 * The segments on which a label of `lenLabel` characters widens no box past its
 * limit; all of them if none does (the label is then broken, see breakToFitBoxes).
 */
function withoutOverGrowth(limits: LabelWidthLimits, segments: LabelSegment[], lenLabel: number): LabelSegment[] {
  const fitting = segments.filter(s => lenLabel <= widthLimitOn(limits, s.line))
  return fitting.length > 0 ? fitting : segments
}

/**
 * Break the label at its blanks if it is wider than the boxes on its line may
 * grow (see widthLimitOn); a word longer than that stays whole and widens the
 * boxes up to its own length. Returns the width of the label.
 */
function breakToFitBoxes(limits: LabelWidthLimits, edge: AsciiEdge, line: [GridCoord, GridCoord]): number {
  const limit = widthLimitOn(limits, line)
  if (maxLineWidth(edge.text) > limit) edge.text = wrapLabel(edge.text, Math.max(limit, 1))
  return maxLineWidth(edge.text)
}

/** Cells a label between two bars needs besides its text: both corners, a blank on each side of the text and a line cell beside each blank. */
const BAR_LABEL_CELLS = 6

/** Whether the edge runs against the flow from one bar to another. */
function isBetweenBars(graph: AsciiGraph, edge: AsciiEdge): boolean {
  return isBarEnd(edge, true) && isBarEnd(edge, false) && isAgainstFlow(graph, edge)
}

/**
 * A label on a horizontal line between two bars (an edge against the flow, see
 * bar-ends.ts): the boxes between the bars keep the width of their names. Only
 * what the line lacks is added, to the end column behind the boxes. It holds
 * its bar in the middle, so only half of the growth reaches the line, and the
 * gap before the first bar stays as it is.
 */
function requestRoomBetweenBars(requests: SizeRequests, line: [GridCoord, GridCoord], lenLabel: number): void {
  const [a, b] = line.map(c => gridToDrawingCoord(requests.view(), c).x) as [number, number]
  const lack = lenLabel + BAR_LABEL_CELLS - (Math.abs(a - b) + 1)
  if (lack <= 0) return
  const last = Math.max(line[0].x, line[1].x)
  requests.request('x', last, requests.width(last) + 2 * lack, 'label')
}

/**
 * The width a column needs for the label on `line`. The line of an edge at a
 * fork or join bar starts in the middle of its column, at the junction that
 * becomes the bar (see fork-bars.ts): the column must be twice as wide for the line to have the length the label needs.
 */
function labelRoom(edge: AsciiEdge, line: [GridCoord, GridCoord], lenLabel: number): number {
  const horizontal = isHorizontal(line)
  const room = lenLabel + 2 + (horizontal ? LINE_LABEL_PADDING : 0)
  return horizontal && isBarBundled(edge) ? 2 * room : room
}

/**
 * Cells a label on a horizontal line needs besides its text and the usual 2:
 * the blank before and after the text (see draw-labels.ts) and one more line
 * cell beside each of them, so the line shows on both sides.
 */
const LINE_LABEL_PADDING = 4

function isHorizontal(line: [GridCoord, GridCoord]): boolean {
  return line[0].y === line[1].y
}

/** Blank rows around a label in all: one above it and one below it. */
const LABEL_ROW_CLEARANCE = 2

/**
 * The height a row needs so that a label of `rows` rows fits inside it,
 * centred on its middle row: a blank row above it, a blank row below it, and
 * one more below for the arrowhead the line may end in.
 */
function heightForLabel(rows: number): number {
  const above = Math.floor((rows - 1) / 2)
  let height = rows + LABEL_ROW_CLEARANCE
  while (Math.floor(height / 2) - above < 1 || Math.floor(height / 2) - above + rows > height - 2) height++
  return height
}

/** A row that is none of: a line of a frame, a fine row, a row of a box. */
function isPlainRow(graph: AsciiGraph, y: number): boolean {
  const inBox = graph.nodes.some(n => y >= n.gridCoord!.y && y <= n.gridCoord!.y + graph.block.last)
  return !inBox && graph.frames.lineAt('y', y) === undefined && graph.fineLines.rows.kindOf(y) === undefined
}

/**
 * Make room for the rows of a label on a vertical segment.
 * Take the plain row that is highest so far (the first one on a tie).
 * Labels of one stretch of lines share a row that way.
 * Make that row high enough for the label (see heightForLabel).
 * Plain means: not in a box, not a frame line, not a fine row.
 * On a frame or a box the label would lie on the frame, its title or the box.
 * If the segment has no plain row, see requestAtBend.
 */
function requestLabelRows(
  graph: AsciiGraph, requests: SizeRequests, line: [GridCoord, GridCoord], edge: AsciiEdge,
): void {
  const rows = plainRowsOf(graph, line)
  if (rows.length === 0) return requestAtBend(graph, requests, line, edge)
  const row = rows.reduce((best, y) => (requests.height(y) > requests.height(best) ? y : best))
  requests.request('y', row, heightForLabel(splitLines(edge.text).length), 'label')
}

/**
 * A vertical segment with no plain row may end in one, where the line bends.
 * The bend sits in the middle of that row, so the segment gets only half of it.
 * Make the row twice as high as the label needs, plus the blank rows.
 */
function requestAtBend(
  graph: AsciiGraph, requests: SizeRequests, line: [GridCoord, GridCoord], edge: AsciiEdge,
): void {
  if (line[0].x !== line[1].x) return
  const end = line.find(c => isPlainRow(graph, c.y))
  if (end) requests.request('y', end.y, 2 * splitLines(edge.text).length + LABEL_ROW_CLEARANCE, 'label')
}

/** The plain rows strictly inside a vertical segment, none for any other. */
function plainRowsOf(graph: AsciiGraph, line: [GridCoord, GridCoord]): number[] {
  if (line[0].x !== line[1].x) return []
  const first = Math.min(line[0].y, line[1].y)
  const last = Math.max(line[0].y, line[1].y)
  const rows: number[] = []
  for (let y = first + 1; y < last; y++) if (isPlainRow(graph, y)) rows.push(y)
  return rows
}

/**
 * The column that gets wider for a label on the segment: the middle one of
 * its main columns. A fine column of docks beside the middle of a box does
 * not count, even if used: it keeps the size of its partner (see
 * grid-dock-sizes.ts). A segment on such a column alone gets that column,
 * which keeps its size all the same (see requestLabelColumn).
 */
function labelColumn(graph: AsciiGraph, line: [GridCoord, GridCoord]): number {
  const minX = Math.min(line[0].x, line[1].x)
  const maxX = Math.max(line[0].x, line[1].x)
  const main: number[] = []
  for (let x = minX; x <= maxX; x++) if (graph.fineLines.columns.kindOf(x) === undefined) main.push(x)
  return main[Math.floor((main.length - 1) / 2)] ?? minX
}

interface LabelSegment {
  line: [GridCoord, GridCoord]
  width: number
  index: number
  isVertical: boolean
}

/** Collect all segments of the edge path with their widths and orientation. */
function collectLabelSegments(requests: SizeRequests, edge: AsciiEdge): LabelSegment[] {
  const segments: LabelSegment[] = []

  for (let i = 1; i < edge.path.length; i++) {
    const p1 = edge.path[i - 1]!
    const p2 = edge.path[i]!
    const line: [GridCoord, GridCoord] = [p1, p2]
    const width = calculateLineWidth(requests, line)
    // A segment is vertical if X coords are same, horizontal if Y coords are same
    const isVertical = p1.x === p2.x
    segments.push({ line, width, index: i, isVertical })
  }
  return segments
}

/**
 * The segments of an edge that may carry its label. An edge in a bundle at a
 * fork or join bar carries it on the line beside the bar only: the junction
 * between the lines becomes the bar (see fork-bars.ts).
 */
function labelStretches(edge: AsciiEdge, segments: LabelSegment[]): LabelSegment[] {
  if (isBarBundled(edge)) return edge.bundle!.type === 'fan-out' ? segments.slice(-1) : segments.slice(0, 1)
  return withoutBarEnds(edge, segments)
}

/** The segments of an edge against the flow without the ones that run along a bar it meets: the bar covers them (see bar-ends.ts). */
function withoutBarEnds(edge: AsciiEdge, segments: LabelSegment[]): LabelSegment[] {
  const first = isBarEnd(edge, true) ? 1 : 0
  const last = isBarEnd(edge, false) ? 1 : 0
  const inner = segments.slice(first, segments.length - last)
  return inner.length > 0 ? inner : segments
}

/**
 * Ask for room for a label in a column. A border column of a box stays as it is
 * (its wall would move away from the edges docking there); the room goes to
 * the column beside it instead, on the side away from the box, where the label
 * can stand next to its line (see draw-labels.ts). A frame line never gets the
 * room, and a padding line of a frame only if no plain column is at hand: the
 * frame would grow with it, also where the label passes beside the frame.
 */
function requestLabelColumn(
  graph: AsciiGraph, requests: SizeRequests, x: number, width: number, nodeBorders: Map<number, number>,
): void {
  // A line beside the middle of a box keeps its size: its label gets room elsewhere (see side-line-labels.ts)
  if (graph.fineLines.columns.kindOf(x) !== undefined) return
  const outside = nodeBorders.get(x)
  const candidates = outside === undefined ? [x, x - 1, x + 1] : [x + outside]
  const free = candidates.filter(c => c >= 0 && !nodeBorders.has(c) && graph.frames.lineAt('x', c)?.role !== 'frame')
  const column = free.find(c => graph.frames.lineAt('x', c) === undefined) ?? free[0]
  if (column === undefined) return
  requests.request('x', column, width, 'label')
}

/**
 * Give the labels beside a vertical line at the right edge of the picture the
 * room they lack. A line in the middle of its column has only half of it
 * right of itself, and no neighbour column lends the rest. If the label does
 * not stand left of the line either, with a blank, because a box or a foreign
 * line is in the way, the column grows by as much as the right side lacks.
 * Run after the room of all lines is asked for, before the sizes are settled.
 */
export function requestRoomRightOfLastLines(graph: AsciiGraph, requests: SizeRequests): void {
  for (const edge of graph.edges) {
    const [a, b] = edge.labelLine
    if (edge.text.length === 0 || edge.from === edge.to || !a || !b || a.x !== b.x) continue
    if (!isLastColumn(requests, a.x) || fitsLeftOfLine(graph, requests, edge, a.x)) continue
    const needed = maxLineWidth(edge.text) + 1
    let size = requests.size('x', a.x)
    while (size - Math.floor(size / 2) - 1 < needed) size++
    requests.request('x', a.x, size, 'label')
  }
}

/** Whether nothing lies right of the column. */
function isLastColumn(requests: SizeRequests, column: number): boolean {
  return [...requests.view().columnWidth.keys()].every(x => x <= column)
}

/**
 * Whether the label has a blank and its width left of the line in the rows of its segment: no box and no foreign vertical line reaches into that stretch.
 * The right edge of a box stands for the line of its last column, which the drawn width of the box only approximates.
 */
function fitsLeftOfLine(graph: AsciiGraph, requests: SizeRequests, edge: AsciiEdge, column: number): boolean {
  const view = requests.view()
  const lineX = gridToDrawingCoord(view, { x: column, y: 0 }).x
  const reach = lineX - maxLineWidth(edge.text) - 2
  // The label stands between the rows where the segment ends, not in them
  const [top, bottom] = [Math.min(...edge.labelLine.map(c => c.y)) + 1, Math.max(...edge.labelLine.map(c => c.y)) - 1]
  const rowsMeet = (from: number, to: number) => from <= bottom && to >= top
  const drawnX = (x: number) => gridToDrawingCoord(view, { x, y: 0 }).x
  const isEnd = (n: AsciiNode) => [top - 1, bottom + 1].some(y => y >= n.gridCoord!.y && y <= n.gridCoord!.y + graph.block.last)
  const boxInWay = graph.nodes.some(n => !isEnd(n) && rowsMeet(n.gridCoord!.y, n.gridCoord!.y + graph.block.last)
    && n.gridCoord!.x < column && drawnX(n.gridCoord!.x + graph.block.last) >= reach)
  const lineInWay = graph.edges.some(other => other !== edge && other.path.some((p, i) => {
    const q = other.path[i + 1]
    return q !== undefined && p.x === q.x && p.x < column && rowsMeet(Math.min(p.y, q.y), Math.max(p.y, q.y)) && drawnX(p.x) >= reach
  }))
  return !boxInWay && !lineInWay
}

/**
 * A back edge on the detour (see determinePath) carries its label on the
 * outer vertical piece, so that piece's column is widened. Otherwise the
 * column right next to the box gets wider, and arrow and line stand next to
 * the box without a connection. Returns true if the label was placed.
 */
function labelOnDetourSide(
  graph: AsciiGraph, requests: SizeRequests, edge: AsciiEdge, segments: LabelSegment[], nodeBorders: Map<number, number>,
): boolean {
  const isVerticalFlow = graph.config.graphDirection === 'TD'
  const hasReverse = graph.edges.some(e => e !== edge && reverseEnds(e, edge))
  if (!(isVerticalFlow && hasReverse)) return false

  const pathLen = edge.path.length
  const inner = segments.filter(s => s.isVertical && s.index > 1 && s.index < pathLen - 1)
  const side = inner.find(s => plainRowsOf(graph, s.line).length > 0) ?? inner[0]
  if (!side) return false

  requestLabelColumn(graph, requests, side.line[0].x, maxLineWidth(edge.text) + 2, nodeBorders)
  requestLabelRows(graph, requests, side.line, edge)
  edge.labelLine = [side.line[0], side.line[1]]
  return true
}

/** The latest segment (closest to the target) that is wide enough, if any. */
function lastWideEnough(segments: LabelSegment[], lenLabel: number): LabelSegment | undefined {
  const wide = segments.filter(s => s.width >= lenLabel)
  wide.sort((a, b) => b.index - a.index)
  return wide[0]
}

/** Whether two straight segments lie on one line and share more than a point. */
function overlaps(a: [GridCoord, GridCoord], b: [GridCoord, GridCoord]): boolean {
  const span = (l: [GridCoord, GridCoord], axis: 'x' | 'y') => [Math.min(l[0][axis], l[1][axis]), Math.max(l[0][axis], l[1][axis])]
  for (const [along, across] of [['x', 'y'], ['y', 'x']] as const) {
    const flat = (l: [GridCoord, GridCoord]) => l[0][across] === l[1][across]
    if (!flat(a) || !flat(b) || a[0][across] !== b[0][across]) continue
    const [a0, a1] = span(a, along)
    const [b0, b1] = span(b, along)
    if (Math.min(a1!, b1!) > Math.max(a0!, b0!)) return true
  }
  return false
}

/**
 * Choose the segment for the label. Prefer segments near the end of the path
 * (closer to target), excluding the first segment, which is often shared
 * between edges from the same source node. Then any wide enough segment, then
 * the widest one. In each step a free segment comes first (`isFree`): no other
 * label on it, and its label column no border column of a node (widening that
 * moves the box wall away from the edges that dock there).
 */
function pickLabelLine(
  edge: AsciiEdge, segments: LabelSegment[], lenLabel: number, isFree: (s: LabelSegment) => boolean,
): [GridCoord, GridCoord] {
  const later = segments.filter(s => s.index > 1)
  const free = segments.filter(isFree)
  const choice = lastWideEnough(later.filter(isFree), lenLabel)
    ?? lastWideEnough(free, lenLabel)
    ?? widest(free)
    ?? lastWideEnough(later, lenLabel)
    ?? lastWideEnough(segments, lenLabel)
    ?? widest(segments)
  return choice?.line ?? [edge.path[0]!, edge.path[1]!]
}

/** The widest segment, the first of equal ones. */
function widest(segments: LabelSegment[]): LabelSegment | undefined {
  return [...segments].sort((a, b) => b.width - a.width)[0]
}

/** Cells draw-labels.ts keeps free at each end of a line for a label on it (`inside`: from + 2 to to - 2). */
const INSIDE_MARGIN = 2

/** Cells the 'clear' test of draw-labels.ts wants around the text besides that margin: the ring on each side. */
const RING = 2

/**
 * Whether the label, with its blanks, stands on the horizontal line as it is
 * drawn: mirrors `inside` (the text keeps INSIDE_MARGIN cells off each end of
 * the line) and the ring of `fits` in 'clear' mode (RING more cells in all).
 * The line spans |a - b| + 1 cells, ends included.
 */
function paddedLabelFits(requests: SizeRequests, line: [GridCoord, GridCoord], lenLabel: number): boolean {
  const [a, b] = line.map(c => gridToDrawingCoord(requests.view(), c).x)
  const room = Math.abs(a! - b!) + 1 - 2 * INSIDE_MARGIN
  return room >= lenLabel + 2 + RING
}

/** Calculate the total character width of a line segment by summing column widths. */
function calculateLineWidth(requests: SizeRequests, line: [GridCoord, GridCoord]): number {
  let total = 0
  const startX = Math.min(line[0].x, line[1].x)
  const endX = Math.max(line[0].x, line[1].x)
  for (let x = startX; x <= endX; x++) {
    total += requests.width(x)
  }
  return total
}
