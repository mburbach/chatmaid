// ============================================================================
// Box outlines — where the walls of a node stand
//
// A node is drawn inside a bounding box of width x height cells. The outline
// says, for every row of that box, where its left and right wall stand and
// what they are made of. Rectangle-like shapes have their walls on the edge
// of the box, with the corner characters of their shape. The slanted shapes
// (parallelogram, trapezoid, hexagon, flag) have walls that move in with the
// row; a box taller than the shape spreads the slant over all of its rows.
// Everything that needs to know where a wall stands (drawing the box, docks
// on its top and bottom edge, the end of an edge on a side, the checks)
// asks here, so the geometry of a shape is in one place.
//
//   Hexagon                Parallelogram [/x/]     Trapezoid [/x\]
//       ╱───────╲              ╱─────────╱             ╱───────╲
//      ╱         ╲            ╱         ╱             ╱         ╲
//      <  Hex    >           ╱  Para   ╱             ╱   Trap    ╲
//      ╲         ╱          ╱         ╱             ╱             ╲
//       ╲───────╱          ╱─────────╱             ╱───────────────╲
// ============================================================================

import type { AsciiNodeShape } from '../graph-types.js'
import { getCorners, type CornerChars } from './corners.js'

/** How a wall is made: vertical (a box junction may stand on it), slanted, or the pointed tip of a hexagon or flag. */
export type WallKind = 'straight' | 'slant' | 'tip'

/** The wall cell of one row: where it stands in the box and what it is drawn with. */
export interface Wall {
  x: number
  char: string
  kind: WallKind
}

/** A bar inside a row, like the inner bars of a subroutine. */
export interface Bar {
  x: number
  char: string
}

/** One row of the box. `fill` is the line character drawn between the walls on a top, bottom or lid row. */
export interface OutlineRow {
  left: Wall
  right: Wall
  fill?: string
  bars: Bar[]
}

/** The walls of a box, row by row. `width` and `height` count cells. */
export interface BoxOutline {
  width: number
  height: number
  rows: OutlineRow[]
}

/** The side of a wall: the left or the right one. */
export type WallSide = 'left' | 'right'

/** The smallest height of a box in which a cylinder has its lid line: top, lid, text, bottom. */
const MIN_CYLINDER_LID_HEIGHT = 4

/** Columns a subroutine adds for its two inner bars: a blank and the bar on each side. */
const SUBROUTINE_EXTRA = 4

/** Distance of a subroutine bar from its outer wall. */
const BAR_INSET = 2

// ----------------------------------------------------------------------------
// Slant and room of a shape
// ----------------------------------------------------------------------------

/**
 * How many columns the walls of a shape move in: the slant. It comes from the
 * height of the shape itself, not of the box the grid gives it, so a taller box
 * keeps the angle of the shape and spreads it over its rows.
 */
export function slantOf(shape: AsciiNodeShape, ownHeight: number): number {
  switch (shape) {
    case 'parallelogram':
    case 'parallelogram-alt':
    case 'trapezoid':
    case 'trapezoid-alt':
      return Math.max(0, ownHeight - 1)
    case 'hexagon':
    case 'asymmetric':
      return Math.floor(ownHeight / 2)
    default:
      return 0
  }
}

/** Whether a shape has a top, bottom or side line that is shorter than its box or only part of its rows (a slant, a lid). */
export function hasPartialEdges(shape: AsciiNodeShape): boolean {
  return slantOf(shape, 2) > 0 || shape === 'cylinder'
}

/** The columns the outline of a shape needs beyond a rectangle with the same text. */
export function extraColumns(shape: AsciiNodeShape, slant: number): number {
  switch (shape) {
    case 'parallelogram':
    case 'parallelogram-alt':
    case 'asymmetric':
      return slant
    case 'trapezoid':
    case 'trapezoid-alt':
    case 'hexagon':
      return 2 * slant
    case 'subroutine':
      return SUBROUTINE_EXTRA
    default:
      return 0
  }
}

/**
 * The widths of the outer columns of a shape's block, [left, right]. The left
 * one holds the extra columns. The right one is as wide as the left one is
 * centred: a border column puts its line in its middle (see gridToDrawingCoord),
 * so both stand alike and the dock on the right side meets the right wall.
 */
export function outerColumns(shape: AsciiNodeShape, slant: number): [number, number] {
  const left = 1 + extraColumns(shape, slant)
  return [left, Math.max(1, 2 * Math.floor(left / 2))]
}

// ----------------------------------------------------------------------------
// Characters
// ----------------------------------------------------------------------------

/** The characters a rectangle-like outline is made of. */
interface LineChars extends CornerChars {
  h: string
  v: string
}

/** State end: a double border, to tell it from the start. */
function stateEndChars(useAscii: boolean): LineChars {
  return useAscii
    ? { h: '=', v: '‖', tl: '#', tr: '#', bl: '#', br: '#' }
    : { h: '═', v: '║', tl: '╔', tr: '╗', bl: '╚', br: '╝' }
}

function lineChars(shape: AsciiNodeShape, useAscii: boolean): LineChars {
  if (shape === 'state-end') return stateEndChars(useAscii)
  const line = useAscii ? { h: '-', v: '|' } : { h: '─', v: '│' }
  return { ...line, ...getCorners(shape, useAscii) }
}

/** The characters of the two slanted wall directions: the one that rises to the right, and the one that falls. */
function slashes(useAscii: boolean): { rise: string, fall: string } {
  return useAscii ? { rise: '/', fall: '\\' } : { rise: '╱', fall: '╲' }
}

const straight = (x: number, char: string): Wall => ({ x, char, kind: 'straight' })
const slant = (x: number, char: string): Wall => ({ x, char, kind: 'slant' })
const tip = (x: number, char: string): Wall => ({ x, char, kind: 'tip' })

// ----------------------------------------------------------------------------
// Rows
// ----------------------------------------------------------------------------

/** How far a row of a slanted wall has moved after `y` of `height` rows: 0 on the first row, `slant` on the last, evenly between. */
function ramp(y: number, height: number, slantColumns: number): number {
  return height <= 1 ? 0 : Math.round(slantColumns * y / (height - 1))
}

/** How far a row is from the middle of the box, in columns: `slant` on the first and last row, 0 in the middle. */
function distanceFromMiddle(y: number, height: number, slantColumns: number): number {
  const middle = (height - 1) / 2
  return middle === 0 ? 0 : Math.round(slantColumns * Math.abs(y - middle) / middle)
}

/** Whether row `y` is above (-1), on (0) or below (1) the exact middle row; an even height has no middle row. */
function sideOfMiddle(y: number, height: number): -1 | 0 | 1 {
  const middle = (height - 1) / 2
  return y < middle ? -1 : y > middle ? 1 : 0
}

/** What the rows of an outline are made from. */
interface RowSpec {
  shape: AsciiNodeShape
  width: number
  height: number
  /** The slant of the shape in columns (see slantOf). */
  slant: number
  useAscii: boolean
}

/** Row `y` of the box. */
type RowMaker = (y: number) => OutlineRow

const edgeRow = (left: Wall, right: Wall, fill: string): OutlineRow => ({ left, right, fill, bars: [] })
const plainRow = (left: Wall, right: Wall): OutlineRow => ({ left, right, bars: [] })

/** A row with a fill on the first and last row of the box. */
function framed(height: number, fill: string, make: RowMaker): RowMaker {
  return y => {
    const row = make(y)
    return y === 0 || y === height - 1 ? { ...row, fill } : row
  }
}

/** Rectangle, rounded, circle, diamond, stadium, the double circle and the state marks: straight walls with the corners of the shape. */
function rectangleRows({ shape, width, height, useAscii }: RowSpec): RowMaker {
  const c = lineChars(shape, useAscii)
  return y => {
    if (y === 0) return edgeRow(straight(0, c.tl), straight(width - 1, c.tr), c.h)
    if (y === height - 1) return edgeRow(straight(0, c.bl), straight(width - 1, c.br), c.h)
    return plainRow(straight(0, c.v), straight(width - 1, c.v))
  }
}

/** Subroutine: a rectangle with two bars inside, which join the top and bottom edge with a T. */
function subroutineRows(spec: RowSpec): RowMaker {
  const { width, height, useAscii } = spec
  const c = lineChars('subroutine', useAscii)
  const bars = (char: string): Bar[] => [{ x: BAR_INSET, char }, { x: width - 1 - BAR_INSET, char }]
  const rectangle = rectangleRows(spec)
  return y => {
    const row = rectangle(y)
    const junction = useAscii ? '+' : y === 0 ? '┬' : '┴'
    return { ...row, bars: bars(y === 0 || y === height - 1 ? junction : c.v) }
  }
}

/** Cylinder: a rounded box with a lid line on the second row, once the box has room for the text below it. */
function cylinderRows(spec: RowSpec): RowMaker {
  const { width, height, useAscii } = spec
  const rounded = lineChars('rounded', useAscii)
  const lid = useAscii ? { l: '|', r: '|' } : { l: '├', r: '┤' }
  const rectangle = rectangleRows({ ...spec, shape: 'rounded' })
  return y => {
    if (y === 1 && height >= MIN_CYLINDER_LID_HEIGHT) return edgeRow(straight(0, lid.l), straight(width - 1, lid.r), rounded.h)
    return rectangle(y)
  }
}

/** Parallelogram: both walls lean the same way, the top edge sits `slant` columns to the right (or left for the alt shape). */
function parallelogramRows({ shape, width, height, slant: slantColumns, useAscii }: RowSpec): RowMaker {
  const alt = shape === 'parallelogram-alt'
  const { rise, fall } = slashes(useAscii)
  const char = alt ? fall : rise
  return framed(height, useAscii ? '-' : '─', y => {
    const moved = ramp(y, height, slantColumns)
    const offset = alt ? moved : slantColumns - moved
    return plainRow(slant(offset, char), slant(width - 1 - slantColumns + offset, char))
  })
}

/** Trapezoid: a narrow top and a wide bottom, or the other way round for the alt shape. */
function trapezoidRows({ shape, width, height, slant: slantColumns, useAscii }: RowSpec): RowMaker {
  const alt = shape === 'trapezoid-alt'
  const { rise, fall } = slashes(useAscii)
  return framed(height, useAscii ? '-' : '─', y => {
    const moved = ramp(y, height, slantColumns)
    const inset = alt ? moved : slantColumns - moved
    return plainRow(slant(inset, alt ? fall : rise), slant(width - 1 - inset, alt ? rise : fall))
  })
}

/** Hexagon: a point on each side in the middle row (an even height has none), walls leaning away from it. */
function hexagonRows({ width, height, slant: slantColumns, useAscii }: RowSpec): RowMaker {
  const { rise, fall } = slashes(useAscii)
  return framed(height, useAscii ? '-' : '─', y => {
    const inset = distanceFromMiddle(y, height, slantColumns)
    const side = sideOfMiddle(y, height)
    return plainRow(
      side === 0 ? tip(inset, '<') : slant(inset, side < 0 ? rise : fall),
      side === 0 ? tip(width - 1 - inset, '>') : slant(width - 1 - inset, side < 0 ? fall : rise),
    )
  })
}

/** Flag: straight on the right, a notch on the left that ends in a point in the middle row. */
function flagRows({ width, height, slant: slantColumns, useAscii }: RowSpec): RowMaker {
  const { rise, fall } = slashes(useAscii)
  const c = lineChars('asymmetric', useAscii)
  return y => {
    const notch = slantColumns - distanceFromMiddle(y, height, slantColumns)
    const side = sideOfMiddle(y, height)
    const left = side === 0 ? tip(notch, '>') : slant(notch, side < 0 ? fall : rise)
    if (y === 0) return edgeRow(left, straight(width - 1, c.tr), c.h)
    if (y === height - 1) return edgeRow(left, straight(width - 1, c.br), c.h)
    return plainRow(left, straight(width - 1, c.v))
  }
}

function rowMaker(spec: RowSpec): RowMaker {
  switch (spec.shape) {
    case 'subroutine': return subroutineRows(spec)
    case 'cylinder': return cylinderRows(spec)
    case 'parallelogram':
    case 'parallelogram-alt': return parallelogramRows(spec)
    case 'trapezoid':
    case 'trapezoid-alt': return trapezoidRows(spec)
    case 'hexagon': return hexagonRows(spec)
    case 'asymmetric': return flagRows(spec)
    default: return rectangleRows(spec)
  }
}

/**
 * The outline of a node box of `width` x `height` cells. `slantColumns` is the
 * slant of the shape (see slantOf); shapes without slant ignore it.
 */
export function boxOutline(
  shape: AsciiNodeShape, width: number, height: number, slantColumns: number, useAscii: boolean,
): BoxOutline {
  const make = rowMaker({ shape, width, height, slant: slantColumns, useAscii })
  return { width, height, rows: Array.from({ length: height }, (_, y) => make(y)) }
}

// ----------------------------------------------------------------------------
// Questions about an outline
// ----------------------------------------------------------------------------

/** The wall of a row on one side. */
export function wallOf(outline: BoxOutline, y: number, side: WallSide): Wall {
  return outline.rows[y]![side]
}

/** The row of the middle of the box; an even height has the upper of its two middle rows. */
function middleRow(height: number): number {
  return Math.floor((height - 1) / 2)
}

/** The column the text of the box is centred on: the middle between the walls of the middle row. */
export function labelCenter(outline: BoxOutline): number {
  const row = outline.rows[middleRow(outline.height)]!
  return Math.floor((row.left.x + row.right.x) / 2)
}

/** The first row of a label of `lineCount` lines in a box of `height` rows: the lines are centred on the middle row. */
export function labelStartRow(height: number, lineCount: number): number {
  return middleRow(height) - Math.floor((lineCount - 1) / 2)
}

/** The column where a label line of `length` characters starts, centred on `center`. */
export function lineStartColumn(center: number, length: number): number {
  return center - Math.ceil(length / 2) + 1
}

/** Blanks every label line keeps between its text and the wall (or bar) of its own row. */
const LABEL_MARGIN = 1

/**
 * Whether every line of a label has at least a blank between its text and
 * the walls of its own row. The walls of a slanted shape stand further in on
 * some rows than on others, so the widest line decides on the row it stands in.
 */
export function labelFits(outline: BoxOutline, lineLengths: number[]): boolean {
  const first = labelStartRow(outline.height, lineLengths.length)
  const center = labelCenter(outline)
  return lineLengths.every((length, i) => {
    const row = outline.rows[first + i]
    if (!row) return true
    const left = Math.max(row.left.x, ...row.bars.filter(bar => bar.x < center).map(bar => bar.x))
    const right = Math.min(row.right.x, ...row.bars.filter(bar => bar.x > center).map(bar => bar.x))
    const start = lineStartColumn(center, length)
    return start - left > LABEL_MARGIN && right - (start + length - 1) > LABEL_MARGIN
  })
}

/** Whether a cell is drawn by the outline itself: a wall, a bar or the line between the walls of a top, bottom or lid row. */
export function isOutlineCell(outline: BoxOutline, x: number, y: number): boolean {
  const row = outline.rows[y]
  if (!row) return false
  const onFill = row.fill !== undefined && isInsideWalls(outline, x, y)
  return row.left.x === x || row.right.x === x || row.bars.some(bar => bar.x === x) || onFill
}

/** Whether a cell lies between the walls of its row (the walls themselves excluded). */
export function isInsideWalls(outline: BoxOutline, x: number, y: number): boolean {
  const row = outline.rows[y]
  return row !== undefined && x > row.left.x && x < row.right.x
}

/** Whether a column lies strictly inside the top or bottom edge: not on a corner or a slanted wall. */
export function isInsideEdge(outline: BoxOutline, edge: 'top' | 'bottom', x: number): boolean {
  return isInsideWalls(outline, x, edge === 'top' ? 0 : outline.height - 1)
}

/** Whether the row of the left or right side may hold a dock: all but the corner rows, and the lid line of a cylinder. */
export function isDockRow(outline: BoxOutline, y: number): boolean {
  if (y <= 0 || y >= outline.height - 1) return false
  const row = outline.rows[y]!
  return row.fill === undefined
}

// ----------------------------------------------------------------------------
// Mirror image
// ----------------------------------------------------------------------------

/** The axis a box is mirrored along: 'x' turns left and right round (RL), 'y' turns top and bottom round (BT). */
export type MirrorAxis = 'x' | 'y'

/** The character a wall turns into when its box is mirrored. */
const MIRRORED_CHARS: Readonly<Record<MirrorAxis, Readonly<Record<string, string>>>> = {
  x: {
    '╱': '╲', '╲': '╱', '/': '\\', '\\': '/', '<': '>', '>': '<',
    '┌': '┐', '┐': '┌', '└': '┘', '┘': '└', '╭': '╮', '╮': '╭', '╰': '╯', '╯': '╰',
    '├': '┤', '┤': '├', '╔': '╗', '╗': '╔', '╚': '╝', '╝': '╚', '(': ')', ')': '(',
  },
  y: {
    '╱': '╲', '╲': '╱', '/': '\\', '\\': '/',
    '┌': '└', '└': '┌', '┐': '┘', '┘': '┐', '╭': '╰', '╰': '╭', '╮': '╯', '╯': '╮',
    '╔': '╚', '╚': '╔', '╗': '╝', '╝': '╗', '┬': '┴', '┴': '┬',
  },
}

function mirroredWall(wall: Wall, width: number, axis: MirrorAxis): Wall {
  const char = MIRRORED_CHARS[axis][wall.char] ?? wall.char
  return axis === 'x' ? { ...wall, x: width - 1 - wall.x, char } : { ...wall, char }
}

function mirroredRow(row: OutlineRow, width: number, axis: MirrorAxis): OutlineRow {
  const left = mirroredWall(axis === 'x' ? row.right : row.left, width, axis)
  const right = mirroredWall(axis === 'x' ? row.left : row.right, width, axis)
  const bars = row.bars.map(bar => ({
    x: axis === 'x' ? width - 1 - bar.x : bar.x,
    char: MIRRORED_CHARS[axis][bar.char] ?? bar.char,
  }))
  return { left, right, fill: row.fill, bars }
}

/**
 * The outline of the box mirrored. A graph that is drawn as LR or TD and
 * flipped afterwards (RL, BT, see direction-flip.ts) draws its boxes mirrored
 * while it is drawn, so the lines of the edges meet the walls the box has
 * after the flip. The shape itself never changes with the direction.
 */
export function mirrorOutline(outline: BoxOutline, axis: MirrorAxis): BoxOutline {
  const rows = outline.rows.map(row => mirroredRow(row, outline.width, axis))
  return { ...outline, rows: axis === 'y' ? rows.reverse() : rows }
}
