// ============================================================================
// ASCII renderer — edge labels
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/arrow.go, extended.
// Labels are drawn last, onto the canvas that already holds every box and
// line, so each label can look where it fits: on its own edge, near the
// middle of the segment chosen during routing (determineLabelLine), and
// clear of boxes, foreign lines and other labels. Its own line may run
// through it.
// ============================================================================

import type { Canvas, DrawingCoord } from '../../core/types.js'
import type { AsciiGraph, AsciiEdge, GridCoord } from './graph-types.js'
import { copyCanvas, drawText } from '../../core/canvas.js'
import { splitLines } from '../../core/multiline-draw.js'
import { lineToDrawing } from './grid-coords.js'
import { isHorizontalLoop, stackedLabelRows } from './self-loop-sizes.js'
import { isBarBundled } from './compact-state.js'
import { stemOfBar } from './fork-bars.js'

/** A label at one spot: the rows of text and where each row starts. */
interface Placement {
  rows: { x: number; y: number; text: string }[]
  /** Set for a label on its horizontal line: its blanks wipe the line instead of showing it (see spotsOnHorizontal). */
  onLine?: boolean
}

/** What is already on the canvas: boxes and lines, and the labels placed so far. */
interface Taken {
  canvas: Canvas
  labelCells: Set<string>
}

/** A straight piece of an edge in drawing coordinates. */
type Segment = [DrawingCoord, DrawingCoord]

const key = (x: number, y: number) => `${x},${y}`

/** The labels drawn on a canvas, and the blanks inside their words (so a label is one run of text cells). */
export interface DrawnLabels {
  canvas: Canvas
  blanks: DrawingCoord[]
  /** The edges whose label found no spot (see findPlacement) or stands away from its line (see standsAtOwnLine). */
  lost: AsciiEdge[]
}

/** The cells of the blanks between the first and the last character of a row of a label. */
function innerBlanks(row: Placement['rows'][number]): DrawingCoord[] {
  const first = row.text.search(/\S/)
  const last = row.text.search(/\S\s*$/)
  return [...row.text].flatMap((char, i) => (char === ' ' && i > first && i < last ? [{ x: row.x + i, y: row.y }] : []))
}

/** Draw the labels of all edges onto one canvas, each where it fits best. */
export function drawEdgeLabels(graph: AsciiGraph): DrawnLabels {
  const blanks: DrawingCoord[] = []
  const lost: AsciiEdge[] = []
  const labels = copyCanvas(graph.canvas)
  const taken: Taken = { canvas: graph.canvas, labelCells: new Set() }
  const owners = cellOwners(graph)
  for (const edge of loopsFirst(graph.edges)) {
    if (edge.text.length === 0 || edge.labelLine.length < 2) continue
    const own = (x: number, y: number) => owners.get(key(x, y))?.size === 1 && owners.get(key(x, y))!.has(edge)
    const found = findPlacement(graph, edge, taken, own)
    const placement = found ?? onOwnHorizontalLine(placeAtMiddle(graph, edge), graph, edge)
    if (!found || !standsAtLabelLine(graph, edge, placement)) lost.push(edge)
    for (const row of placement.rows) {
      drawText(labels, { x: row.x, y: row.y }, row.text)
      blanks.push(...innerBlanks(row))
      if (placement.onLine) drawOverOwnLine(row, labels, graph.canvas, own)
      for (const cell of textCells({ rows: [row] })) taken.labelCells.add(key(cell.x, cell.y))
    }
  }
  return { canvas: labels, blanks, lost }
}

/** How far from the line the routing chose for a label its text may stand: on it, or beside it with a blank between. */
const LINE_REACH = 2

/**
 * Whether the text stands on or beside the segment the routing chose for it (see
 * placeLabel), within LINE_REACH cells in both directions. A label moved to another
 * segment of its edge has lost the room the routing made for it. A self edge has its
 * own spots (see loopSpots).
 */
function standsAtLabelLine(graph: AsciiGraph, edge: AsciiEdge, placement: Placement): boolean {
  if (edge.from === edge.to || edge.labelLine.length !== 2) return true
  const [a, b] = lineToDrawing(graph, edge.labelLine) as Segment
  const clamp = (v: number, p: number, q: number) => Math.max(Math.min(p, q), Math.min(v, Math.max(p, q)))
  const near = (cell: DrawingCoord) => Math.abs(cell.x - clamp(cell.x, a.x, b.x)) <= LINE_REACH
    && Math.abs(cell.y - clamp(cell.y, a.y, b.y)) <= LINE_REACH
  return textCells(placement).some(near)
}

/**
 * Write a row of a label on its line so that its blanks stay blanks: the
 * text replaces the straight pieces of its own line and nothing else. The
 * merge of the layers takes a blank for "nothing here", so the cells are
 * written on the canvas itself as well.
 */
function drawOverOwnLine(
  row: Placement['rows'][number], labels: Canvas, canvas: Canvas, own: (x: number, y: number) => boolean,
): void {
  for (const [i, char] of [...row.text].entries()) {
    const x = row.x + i
    if (!insideCanvas(canvas, x, row.y) || !own(x, row.y) || !STRAIGHT.has(canvas[x]![row.y]!)) continue
    labels[x]![row.y] = char
    canvas[x]![row.y] = char
  }
}

/** The edges with the self edges first: their labels have room reserved beside the bracket (see self-loop-sizes.ts), which the labels of other edges must leave. */
function loopsFirst(edges: AsciiEdge[]): AsciiEdge[] {
  return [...edges].sort((a, b) => Number(b.from === b.to) - Number(a.from === a.to))
}

/** For every cell on an edge line: the edges that run through it. */
function cellOwners(graph: AsciiGraph): Map<string, Set<AsciiEdge>> {
  const owners = new Map<string, Set<AsciiEdge>>()
  for (const edge of graph.edges) {
    for (const [from, to] of segmentsOf(graph, edge)) {
      for (const cell of cellsBetween(from, to)) {
        const k = key(cell.x, cell.y)
        owners.set(k, (owners.get(k) ?? new Set()).add(edge))
      }
    }
  }
  return owners
}

/** The straight pieces of the edge's path in drawing coordinates. */
function segmentsOf(graph: AsciiGraph, edge: AsciiEdge): Segment[] {
  const points = lineToDrawing(graph, edge.path)
  return points.slice(1).map((p, i) => [points[i]!, p] as Segment)
}

/**
 * All cells of a piece, both ends included. A piece that is not straight (a
 * path that could not be routed) is drawn across first, then along (see
 * draw-lines.ts), and so are its cells.
 */
function cellsBetween(from: DrawingCoord, to: DrawingCoord): DrawingCoord[] {
  const cells: DrawingCoord[] = []
  const dx = Math.sign(to.x - from.x)
  const dy = Math.sign(to.y - from.y)
  for (let x = from.x; x !== to.x; x += dx) cells.push({ x, y: from.y })
  for (let y = from.y; y !== to.y; y += dy) cells.push({ x: to.x, y })
  cells.push({ ...to })
  return cells
}

/**
 * The first free spot. First with clear space around the text: on the
 * routing's label segment, then on the other segments of the edge (longest
 * first), each walked outwards from its middle. If there is none, the middle
 * of the label segment as long as the text covers nothing but its own line,
 * else any spot that covers nothing but its own line; each of these also
 * moved along its row so that its text, not a blank of it, covers a vertical
 * line (see offTheBlanks).
 */
function findPlacement(
  graph: AsciiGraph, edge: AsciiEdge, taken: Taken, own: (x: number, y: number) => boolean,
): Placement | undefined {
  const sign = flowSign(edge)
  const loopSpot = edge.from === edge.to ? findLoopSpot(graph, edge, taken, own) : undefined
  if (loopSpot) return loopSpot
  // A label of an LR loop that fits nowhere stays below its bracket rather than cover the bracket's floor
  if (edge.from === edge.to && isHorizontalLoop(edge)) return loopSpots(graph, edge)[0]
  const spots = labelSegments(graph, edge).flatMap(segment => candidates(segment, edge.text, sign))
  return spots.find(p => fits(p, taken, own, 'clear'))
    ?? movedToFit([placeAtMiddle(graph, edge), ...spots], taken, own, graph, edge)
}

/** Blanks that the labels of two self edges keep between them in one row, so they do not read as one. */
const LOOP_LABEL_GAP = 2

/** The first free spot of a self edge label: at its place, else (in LR) clear of every line and label a bit further right. */
function findLoopSpot(
  graph: AsciiGraph, edge: AsciiEdge, taken: Taken, own: (x: number, y: number) => boolean,
): Placement | undefined {
  const apart = (p: Placement) => !besideInRow(p, LOOP_LABEL_GAP, [0]).some(c => taken.labelCells.has(key(c.x, c.y)))
  const atPlace = loopSpots(graph, edge).filter(p => fits(p, taken, own, 'covers own line only') && apart(p))
  // A spot that stands right at a foreign line is the last resort
  return atPlace.find(p => !touchesForeignLine(p, taken.canvas, own))
    ?? shiftedLoopSpots(graph, edge).find(p => fits(p, taken, own, 'clear') && apart(p))
    ?? atPlace[0]
}

/** The first spot that, moved off the blanks (see offTheBlanks), covers nothing but its own line. */
function movedToFit(
  spots: Placement[], taken: Taken, own: (x: number, y: number) => boolean, graph: AsciiGraph, edge: AsciiEdge,
): Placement | undefined {
  // A spot a blank away from every foreign vertical line is better than one that touches it
  for (const apart of [true, false]) {
    const acceptable = (p: Placement) => !apart || !touchesForeignLine(p, taken.canvas, own)
    for (const spot of spots) {
      const moved = offTheBlanks(spot, taken.canvas, acceptable)
      // It covers only blanks and straight pieces of its own line, so its inner blanks may wipe that line
      if (acceptable(moved) && fits(moved, taken, own, 'covers own line only')) return onOwnHorizontalLine(moved, graph, edge)
    }
  }
  return undefined
}

/** Whether a row of the text stands right beside a vertical line that is not the edge's own, with no blank between. */
function touchesForeignLine(placement: Placement, canvas: Canvas, own: (x: number, y: number) => boolean): boolean {
  return placement.rows.some(row => [row.x - 1, row.x + row.text.length].some(x =>
    insideCanvas(canvas, x, row.y) && VERTICAL.has(canvas[x]![row.y]!) && !own(x, row.y)))
}

/**
 * The spot for the label of a self edge: outside its bracket (see
 * self-loop-sizes.ts). In TD right of the piece, a blank away, in the rows
 * between the two docks; in LR below the bracket, starting at its first leg.
 */
function loopSpots(graph: AsciiGraph, edge: AsciiEdge): Placement[] {
  const [out, turn, back] = lineToDrawing(graph, edge.path.slice(0, 3))
  const rows = splitLines(edge.text).length
  if (isHorizontalLoop(edge)) return spotsBelowBracket(graph, edge, out!.x, turn!.y, rows, 0)
  return [startingAt(edge.text, turn!.x + 2, Math.floor((turn!.y + back!.y) / 2))]
}

/** The spots below a horizontal bracket, `shift` cells right of its first leg: right below it, then lower and lower while the rows are there. */
function spotsBelowBracket(graph: AsciiGraph, edge: AsciiEdge, x: number, pieceY: number, rows: number, shift: number): Placement[] {
  const lowest = stackedLabelRows(graph, edge) - rows
  return Array.from({ length: lowest + 1 }, (_, lower) => startingAt(edge.text, x + shift, pieceY + 1 + lower + Math.floor((rows - 1) / 2)))
}

/** The spots of an LR loop label moved right along the rows below its bracket, for when a foreign line runs through the first ones. */
function shiftedLoopSpots(graph: AsciiGraph, edge: AsciiEdge): Placement[] {
  if (!isHorizontalLoop(edge)) return []
  const [out, turn] = lineToDrawing(graph, edge.path.slice(0, 2))
  const rows = splitLines(edge.text).length
  const shifts = Array.from({ length: graph.canvas.length }, (_, i) => i + 1)
  return shifts.flatMap(shift => spotsBelowBracket(graph, edge, out!.x, turn!.y, rows, shift))
}

/** The routing's label segment first, then the other segments, longest first; the label of an edge at a fork or join bar stays on its segment: the rest is the bar. */
function labelSegments(graph: AsciiGraph, edge: AsciiEdge): Segment[] {
  if (isBarBundled(edge)) return [stemOfBar(graph, edge)]
  const chosen = lineToDrawing(graph, edge.labelLine) as Segment
  const length = ([a, b]: Segment) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
  const same = ([a, b]: Segment) => a.x === chosen[0].x && a.y === chosen[0].y && b.x === chosen[1].x && b.y === chosen[1].y
  const others = segmentsOf(graph, edge).filter(s => !same(s) && length(s) > 0).sort((a, b) => length(b) - length(a))
  return [chosen, ...others]
}

/**
 * The direction of the edge along the flow: +1 down, -1 up, 0 level. On a
 * vertical piece a label leans towards the source of its edge, so the labels
 * of an edge and its reverse (A → B and B → A) do not meet.
 */
function flowSign(edge: AsciiEdge): number {
  if (edge.path.length < 2) return 0
  return Math.sign(edge.path[edge.path.length - 1]!.y - edge.path[0]!.y)
}

/**
 * The spots for the label along a segment, outwards from the start: the
 * middle, on a vertical piece moved a quarter towards the source of the edge.
 * First every spot on the line, then the spots beside it (right and left of
 * a vertical piece, above and below a horizontal one), so a label rather
 * stands on its line a bit further along than beside it, and last the spots
 * right at a vertical piece. The ends of the
 * segment stay visible: the text keeps off its corners, and on a horizontal
 * piece one line cell stays free at each end.
 */
function candidates(segment: Segment, label: string, sign: number): Placement[] {
  const [a, b] = segment
  const vertical = a.x === b.x
  const from = vertical ? Math.min(a.y, b.y) : Math.min(a.x, b.x)
  const to = vertical ? Math.max(a.y, b.y) : Math.max(a.x, b.x)
  const middle = from + Math.floor((to - from) / 2)
  const lean = vertical && sign !== 0 ? -sign * Math.max(1, Math.floor((to - from) / 4)) : 0
  const start = middle + lean
  const preferred = lean > 0 ? 1 : -1
  const tiers: Placement[][] = [[], [], []]
  for (let distance = 0; distance <= to - from; distance++) {
    for (const side of distance === 0 ? [0] : [preferred, -preferred]) {
      const at = start + side * distance
      if (at <= from || at >= to) continue
      const spots = vertical ? spotsOnVertical(label, a.x, at) : spotsOnHorizontal(label, at, a.y, from, to)
      spots.forEach((tier, i) => tiers[i]!.push(...tier.filter(p => p !== undefined)))
    }
  }
  return tiers.flat()
}

/**
 * On a vertical line at row y, in tiers (see candidates): across the line;
 * right and left of it a blank apart; right and left of it touching it.
 */
function spotsOnVertical(label: string, x: number, y: number): Placement[][] {
  const width = Math.max(...splitLines(label).map(line => line.length))
  const beside = (gap: number) => [startingAt(label, x + 1 + gap, y), startingAt(label, x - width - gap, y)]
  return [[centeredAt(label, x, y)], beside(1), beside(0)]
}

/**
 * On a horizontal line centred at x, in tiers (see candidates): on it; above
 * and below it. Each only if the text stays inside the line (else undefined).
 */
function spotsOnHorizontal(label: string, x: number, y: number, from: number, to: number): (Placement | undefined)[][] {
  const lines = splitLines(label)
  const inside = (p: Placement) => p.rows.every(row => row.x >= from + 2 && row.x + row.text.length - 1 <= to - 2)
  const shift = Math.ceil((lines.length + 1) / 2)
  const within = (p: Placement) => inside(p) ? p : undefined
  return [[within(onLine(centeredAt(padded(label), x, y)))], [within(centeredAt(label, x, y - shift)), within(centeredAt(label, x, y + shift))]]
}

/** The label with one blank before and after every row, so the line stops short of the text on both sides. */
function padded(label: string): string {
  return splitLines(label).map(line => ` ${line} `).join('\n')
}

/** The placement marked as standing on its line, if one of its rows lies on the horizontal piece that carries the edge's label; else as it is. */
function onOwnHorizontalLine(placement: Placement, graph: AsciiGraph, edge: AsciiEdge): Placement {
  if (edge.from === edge.to || edge.labelLine.length !== 2) return placement
  const [a, b] = lineToDrawing(graph, edge.labelLine as GridCoord[])
  const horizontal = a!.y === b!.y
  return horizontal && placement.rows.some(row => row.y === a!.y) ? onLine(placement) : placement
}

/** The placement marked as standing on its line. */
function onLine(placement: Placement): Placement {
  return { ...placement, onLine: true }
}

/** The cells the text of the label covers when it is centred on the cell (x, y), as on its line. */
export function centredTextCells(label: string, x: number, y: number): DrawingCoord[] {
  return textCells(centeredAt(label, x, y))
}

/** The label with its rows centred on the cell (x, y). */
function centeredAt(label: string, x: number, y: number): Placement {
  return rowsAt(label, y, text => x - Math.floor(text.length / 2))
}

/** The label with its rows starting at column x, the block centred on row y. */
function startingAt(label: string, x: number, y: number): Placement {
  return rowsAt(label, y, () => x)
}

/** The label's rows stacked around row y, each row starting at the column `startOf` gives. */
function rowsAt(label: string, y: number, startOf: (text: string) => number): Placement {
  const lines = splitLines(label)
  const top = y - Math.floor((lines.length - 1) / 2)
  return { rows: lines.map((text, i) => ({ x: startOf(text), y: top + i, text })) }
}

/** Straight pieces of a line (Unicode and ASCII), the only part of its own line a label may touch. */
const STRAIGHT = new Set([...'─┄━═│┆┃║-|.:=‖'])

/** Vertical pieces of a line (Unicode and ASCII): one shows through a blank of a text across it and splits the text. */
const VERTICAL = new Set([...'│┆┃║|:‖'])

/**
 * Whether the label fits. 'clear': the text and every cell around it are
 * blank or a straight piece of the own line alone, so the label neither
 * covers nor touches a box, a foreign line, a corner, an arrowhead or another
 * label, and another label in the same row stays LABEL_GAP_IN_ROW blanks
 * away; cells beyond the edge of the picture count as blank. 'covers own
 * line only': the same for the text cells alone. In both modes the label may
 * cover straight pieces of its own line only, never a corner, an arrowhead or
 * a junction, and never a cell outside the canvas; no vertical line may run
 * through a blank of the text (see splitByLine). Two labels in one row keep
 * at least a blank between them in both modes.
 */
function fits(
  placement: Placement, taken: Taken, own: (x: number, y: number) => boolean,
  mode: 'clear' | 'covers own line only',
): boolean {
  const free = (x: number, y: number) => {
    if (!insideCanvas(taken.canvas, x, y) || taken.labelCells.has(key(x, y))) return false
    const char = taken.canvas[x]![y]!
    return char === ' ' || (own(x, y) && STRAIGHT.has(char))
  }
  const text = textCells(placement)
  if (!text.every(c => insideCanvas(taken.canvas, c.x, c.y))) return false
  if (splitByLine(placement, taken.canvas)) return false
  // Beyond the edge of the picture there is nothing to keep clear of
  const cells = mode === 'clear' ? surrounding(placement).filter(c => insideCanvas(taken.canvas, c.x, c.y)) : text
  const gap = mode === 'clear' ? besideInRow(placement, LABEL_GAP_IN_ROW, [-1, 0, 1]) : besideInRow(placement, 1, [0])
  if (gap.some(c => taken.labelCells.has(key(c.x, c.y)))) return false
  return cells.every(c => free(c.x, c.y))
}

/** Whether a vertical line runs through a blank of the text: the label would read as two. */
function splitByLine(placement: Placement, canvas: Canvas): boolean {
  return placement.rows.some(row => [...row.text].some((char, i) => char === ' ' && VERTICAL.has(canvas[row.x + i]![row.y]!)))
}

/**
 * The placement moved along its rows by the fewest cells so that no vertical
 * line runs through a blank of the text and `acceptable` holds: where no spot beside the line is
 * free, a letter covers the line instead. Unmoved if no such shift exists.
 */
function offTheBlanks(placement: Placement, canvas: Canvas, acceptable: (moved: Placement) => boolean = () => true): Placement {
  const width = Math.max(...placement.rows.map(row => row.text.length))
  for (let distance = 0; distance <= width; distance++) {
    for (const dx of distance === 0 ? [0] : [distance, -distance]) {
      const moved = { rows: placement.rows.map(row => ({ ...row, x: row.x + dx })) }
      if (textCells(moved).every(c => insideCanvas(canvas, c.x, c.y)) && !splitByLine(moved, canvas) && acceptable(moved)) return moved
    }
  }
  return placement
}

/**
 * Blanks two labels keep between them in one row in the 'clear' mode. With
 * less, two short labels side by side read as one ("resume start").
 */
export const LABEL_GAP_IN_ROW = 3

/**
 * The cells up to `gap` left and right of the text, in its rows shifted by
 * each of `rowShifts`. With the rows above and below as well, a label beside
 * it stands level or a blank row apart, not one row off.
 */
function besideInRow(placement: Placement, gap: number, rowShifts: number[]): DrawingCoord[] {
  return placement.rows.flatMap(row => rowShifts.map(shift => row.y + shift).flatMap(y =>
    Array.from({ length: gap }, (_, i) => [
      { x: row.x - 1 - i, y },
      { x: row.x + row.text.length + i, y },
    ]).flat()))
}

function insideCanvas(canvas: Canvas, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < canvas.length && y < (canvas[0]?.length ?? 0)
}

function textCells(placement: Placement): DrawingCoord[] {
  return placement.rows.flatMap(row => [...row.text].map((_, i) => ({ x: row.x + i, y: row.y })))
}

/** The text cells and the ring of cells around each row. */
function surrounding(placement: Placement): DrawingCoord[] {
  return placement.rows.flatMap(row => {
    const cells: DrawingCoord[] = []
    for (let x = row.x - 1; x <= row.x + row.text.length; x++) {
      for (let y = row.y - 1; y <= row.y + 1; y++) cells.push({ x, y })
    }
    return cells
  })
}

/**
 * The old place, used when no spot is free: the middle of the label segment,
 * moved right or down if it would start outside the picture.
 */
function placeAtMiddle(graph: AsciiGraph, edge: AsciiEdge): Placement {
  const [a, b] = lineToDrawing(graph, edge.labelLine as GridCoord[]) as Segment
  const x = Math.min(a.x, b.x) + Math.floor(Math.abs(a.x - b.x) / 2)
  const y = Math.min(a.y, b.y) + Math.floor(Math.abs(a.y - b.y) / 2)
  const placement = centeredAt(edge.text, x, y)
  const dx = Math.max(0, -Math.min(...placement.rows.map(row => row.x)))
  const dy = Math.max(0, -Math.min(...placement.rows.map(row => row.y)))
  return { rows: placement.rows.map(row => ({ ...row, x: row.x + dx, y: row.y + dy })) }
}
