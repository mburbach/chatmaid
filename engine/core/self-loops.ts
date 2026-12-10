// ============================================================================
// Self-relationship loops on the right side of a box
//
// A relationship of a box to itself leaves the box through its right wall on
// one row, runs right, down, and back into the wall on a row further down.
// The label stands right of the vertical piece, one space away. Several loops
// of one box nest: each further loop lies around the previous one, on rows
// and a column of its own. Geometry only: callers reserve the room in their
// layout (height, width) and add their own markers.
//
//   ┌───┐
//   │   ├─┐
//   │ A │ │ label
//   │   │◄┘
//   └───┘
// ============================================================================

import type { LineCanvas } from './line-canvas.js'

/** What a diagram asks of one loop. */
export interface LoopSpec {
  labelLines: string[]
  /** Columns from the wall to the vertical piece, at least (room for the end markers). */
  reach: number
}

/** Where one loop runs. Rows count from the top row of the box, columns from its right wall. */
export interface LoopShape {
  /** Row where the loop leaves the box and the row where it comes back. */
  exit: number
  entry: number
  /** Column of the vertical piece. */
  column: number
  labelRow: number
  labelColumn: number
}

export interface LoopPlan {
  /** In the order of the specs, innermost first. */
  shapes: LoopShape[]
  /** Smallest box height that holds all loops (both border rows included). */
  height: number
  /** Last column right of the wall that a loop or label uses. */
  extent: number
}

const labelWidth = (spec: LoopSpec) => Math.max(0, ...spec.labelLines.map(line => line.length))

/** Space between a vertical piece and its label. */
const LABEL_GAP = 1
/** Columns between two nested vertical pieces without label. */
const NEST_GAP = 2

/** Rows: the first loop is innermost, each further one leaves one row higher and returns one row lower. */
function planRows(specs: LoopSpec[]): Array<{ exit: number; entry: number }> {
  const rows: Array<{ exit: number; entry: number }> = []
  specs.forEach((spec, i) => {
    const exit = specs.length - i
    const needed = exit + Math.max(1, spec.labelLines.length) + 1
    rows.push({ exit, entry: Math.max(needed, i > 0 ? rows[i - 1]!.entry + 1 : 0) })
  })
  return rows
}

/** Columns: a loop lies further out than the label of the loop inside it. */
function planColumns(specs: LoopSpec[]): number[] {
  const columns: number[] = []
  specs.forEach((spec, i) => {
    const previous = i > 0 ? columns[i - 1]! + labelSpace(specs[i - 1]!) + NEST_GAP : 0
    columns.push(Math.max(spec.reach, previous))
  })
  return columns
}

/** Columns the label of a loop uses right of its vertical piece, with the space before and after. */
function labelSpace(spec: LoopSpec): number {
  const width = labelWidth(spec)
  return width > 0 ? LABEL_GAP + width : 0
}

/** Place the loops of one box (innermost first). */
export function planSelfLoops(specs: LoopSpec[]): LoopPlan {
  const rows = planRows(specs)
  const columns = planColumns(specs)
  const shapes = specs.map((spec, i) => {
    const { exit, entry } = rows[i]!
    const free = entry - exit - 1
    const labelRow = exit + 1 + Math.floor((free - spec.labelLines.length) / 2)
    return { exit, entry, column: columns[i]!, labelRow, labelColumn: columns[i]! + 1 + LABEL_GAP }
  })
  const last = specs.length - 1
  return {
    shapes,
    height: rows[last]!.entry + 2,
    extent: columns[last]! + labelSpace(specs[last]!),
  }
}

/** Columns right of a box that its loops keep free: their extent and a blank column. */
export function loopRoom(plan: LoopPlan | undefined): number {
  return plan ? plan.extent + 2 : 0
}

/** Stroke characters of a loop. */
export interface LoopStroke {
  h: string
  v: string
  /** Corner characters, top right and bottom right of the loop. */
  topRight: string
  bottomRight: string
}

/** Stroke of a loop: solid or dashed, Unicode or ASCII. */
export function loopStroke(dashed: boolean, useAscii: boolean): LoopStroke {
  return {
    h: dashed ? (useAscii ? '.' : '╌') : (useAscii ? '-' : '─'),
    v: dashed ? (useAscii ? ':' : '┊') : (useAscii ? '|' : '│'),
    topRight: useAscii ? '+' : '┐',
    bottomRight: useAscii ? '+' : '┘',
  }
}

/** Draw the lines of a loop: out of the wall, down its column and back. Call canvas.startGroup() before. */
export function drawLoopLines(canvas: LineCanvas, wallX: number, boxY: number, shape: LoopShape, stroke: LoopStroke): void {
  const x = wallX + shape.column
  for (let dx = 1; dx < shape.column; dx++) {
    canvas.set(wallX + dx, boxY + shape.exit, stroke.h, 'line')
    canvas.set(wallX + dx, boxY + shape.entry, stroke.h, 'line')
  }
  for (let y = shape.exit + 1; y < shape.entry; y++) canvas.set(x, boxY + y, stroke.v, 'line')
  canvas.set(x, boxY + shape.exit, stroke.topRight, 'corner')
  canvas.set(x, boxY + shape.entry, stroke.bottomRight, 'corner')
  for (const row of [shape.exit, shape.entry]) crossDivider(canvas, wallX, boxY + row)
}

/** Where a loop leaves or enters the box on a divider row, the end of the divider turns into a crossing. */
function crossDivider(canvas: LineCanvas, wallX: number, y: number): void {
  if (canvas.at(wallX, y) === '┤') canvas.set(wallX, y, '┼', 'junction')
}

/** Write the label right of the vertical piece. */
export function drawLoopLabel(canvas: LineCanvas, wallX: number, boxY: number, shape: LoopShape, labelLines: string[]): void {
  canvas.writeLines(wallX + shape.labelColumn, boxY + shape.labelRow, labelLines)
}

/** Height a box of these sections has, as drawMultiBox draws it. */
export function sectionsHeight(sections: string[][]): number {
  return sections.reduce((sum, section) => sum + Math.max(section.length, 1), 0) + sections.length + 1
}

/**
 * Sections of a box that is `height` rows high at least: a box with one
 * section gets blank rows above and below its text, one with several gets
 * them at the end of the last section.
 */
export function padSections(sections: string[][], height: number): string[][] {
  const extra = height - sectionsHeight(sections)
  if (extra <= 0) return sections
  const blanks = (count: number) => Array<string>(count).fill('')
  if (sections.length === 1) {
    const above = Math.floor(extra / 2)
    return [[...blanks(above), ...sections[0]!, ...blanks(extra - above)]]
  }
  const last = sections.length - 1
  return sections.map((section, i) => (i === last ? [...section, ...blanks(extra)] : section))
}
