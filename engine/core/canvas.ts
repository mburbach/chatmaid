// ============================================================================
// ASCII renderer — 2D text canvas
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/draw.go.
// The canvas is a column-major 2D array of single-character strings.
// canvas[x][y] gives the character at column x, row y.
// ============================================================================

import type { Canvas, DrawingCoord, RoleCanvas } from './types.js'
import type { Picture, Role, Segment } from './picture.js'
import { checkPictureSize, noteCanvasCells } from './budget.js'

/**
 * Create a blank canvas filled with spaces.
 * Dimensions are inclusive: mkCanvas(3, 2) creates a 4x3 grid (indices 0..3, 0..2).
 */
export function mkCanvas(x: number, y: number): Canvas {
  checkPictureSize(x + 1, y + 1)
  noteCanvasCells(x + 1, y + 1)
  const canvas: Canvas = []
  for (let i = 0; i <= x; i++) {
    const col: string[] = []
    for (let j = 0; j <= y; j++) {
      col.push(' ')
    }
    canvas.push(col)
  }
  return canvas
}

/** Create a blank canvas with the same dimensions as the given canvas. */
export function copyCanvas(source: Canvas): Canvas {
  const [maxX, maxY] = getCanvasSize(source)
  return mkCanvas(maxX, maxY)
}

// ============================================================================
// Role canvas creation and management
// ============================================================================

/**
 * Create a blank role canvas filled with nulls.
 * Same dimensions as mkCanvas — column-major, roleCanvas[x][y].
 */
export function mkRoleCanvas(x: number, y: number): RoleCanvas {
  checkPictureSize(x + 1, y + 1)
  noteCanvasCells(x + 1, y + 1)
  const roleCanvas: RoleCanvas = []
  for (let i = 0; i <= x; i++) {
    const col: (Role | null)[] = []
    for (let j = 0; j <= y; j++) {
      col.push(null)
    }
    roleCanvas.push(col)
  }
  return roleCanvas
}

/**
 * Grow the role canvas to fit at least (newX, newY), preserving existing roles.
 * Mutates the role canvas in place and returns it.
 */
export function increaseRoleCanvasSize(roleCanvas: RoleCanvas, newX: number, newY: number): RoleCanvas {
  const currX = roleCanvas.length - 1
  const currY = (roleCanvas[0]?.length ?? 1) - 1
  const targetX = Math.max(newX, currX)
  const targetY = Math.max(newY, currY)
  const grown = mkRoleCanvas(targetX, targetY)
  for (let x = 0; x < grown.length; x++) {
    for (let y = 0; y < grown[0]!.length; y++) {
      if (x < roleCanvas.length && y < roleCanvas[0]!.length) {
        grown[x]![y] = roleCanvas[x]![y]!
      }
    }
  }
  roleCanvas.length = 0
  roleCanvas.push(...grown)
  return roleCanvas
}

/**
 * Set a role at a specific coordinate.
 * Expands the role canvas if necessary.
 */
export function setRole(roleCanvas: RoleCanvas, x: number, y: number, role: Role): void {
  if (x >= roleCanvas.length || y >= (roleCanvas[0]?.length ?? 0)) {
    increaseRoleCanvasSize(roleCanvas, x, y)
  }
  roleCanvas[x]![y] = role
}

// Joining line characters by their arms (up, down, left, right).
// Used by class and ER diagrams.
const ARM_UP = 1
const ARM_DOWN = 2
const ARM_LEFT = 4
const ARM_RIGHT = 8
const ARMS_BY_CHAR: Record<string, number> = {
  '│': ARM_UP | ARM_DOWN,
  '─': ARM_LEFT | ARM_RIGHT,
  '└': ARM_UP | ARM_RIGHT,
  '┘': ARM_UP | ARM_LEFT,
  '┌': ARM_DOWN | ARM_RIGHT,
  '┐': ARM_DOWN | ARM_LEFT,
  '├': ARM_UP | ARM_DOWN | ARM_RIGHT,
  '┤': ARM_UP | ARM_DOWN | ARM_LEFT,
  '┬': ARM_DOWN | ARM_LEFT | ARM_RIGHT,
  '┴': ARM_UP | ARM_LEFT | ARM_RIGHT,
  '┼': ARM_UP | ARM_DOWN | ARM_LEFT | ARM_RIGHT,
}
const CHAR_BY_ARMS = new Map(Object.entries(ARMS_BY_CHAR).map(([ch, arms]) => [arms, ch]))

/**
 * Verbindet zwei Linienzeichen an derselben Stelle, z. B. │ und └ zu ├.
 * Liefert undefined, wenn eines davon kein einfaches Linienzeichen ist.
 */
export function joinLines(a: string, b: string): string | undefined {
  const armsA = ARMS_BY_CHAR[a]
  const armsB = ARMS_BY_CHAR[b]
  if (armsA === undefined || armsB === undefined) return undefined
  return CHAR_BY_ARMS.get(armsA | armsB)
}

/** Returns [maxX, maxY] — the highest valid indices in each dimension. */
function getCanvasSize(canvas: Canvas): [number, number] {
  return [canvas.length - 1, (canvas[0]?.length ?? 1) - 1]
}

/**
 * Grow the canvas to fit at least (newX, newY), preserving existing content.
 * Mutates the canvas in place and returns it.
 */
export function increaseSize(canvas: Canvas, newX: number, newY: number): Canvas {
  const [currX, currY] = getCanvasSize(canvas)
  const targetX = Math.max(newX, currX)
  const targetY = Math.max(newY, currY)
  const grown = mkCanvas(targetX, targetY)
  for (let x = 0; x < grown.length; x++) {
    for (let y = 0; y < grown[0]!.length; y++) {
      if (x < canvas.length && y < canvas[0]!.length) {
        grown[x]![y] = canvas[x]![y]!
      }
    }
  }
  // Mutate in place: splice old contents and replace with grown
  canvas.length = 0
  canvas.push(...grown)
  return canvas
}

// ============================================================================
// Junction merging — Unicode box-drawing character compositing
// ============================================================================

/** All Unicode box-drawing characters that participate in junction merging. */
const JUNCTION_CHARS = new Set([
  '─', '│', '┌', '┐', '└', '┘', '├', '┤', '┬', '┴', '┼', '╴', '╵', '╶', '╷',
])

function isJunctionChar(c: string): boolean {
  return JUNCTION_CHARS.has(c)
}

/** Check if a character is alphanumeric (part of a label). */
function isAlphanumeric(c: string): boolean {
  return /^[a-zA-Z0-9]$/.test(c)
}

/**
 * When two junction characters overlap during canvas merging,
 * resolve them to the correct combined junction.
 * E.g., '─' overlapping '│' becomes '┼'.
 */
const JUNCTION_MAP: Record<string, Record<string, string>> = {
  '─': { '│': '┼', '┌': '┬', '┐': '┬', '└': '┴', '┘': '┴', '├': '┼', '┤': '┼', '┬': '┬', '┴': '┴' },
  '│': { '─': '┼', '┌': '├', '┐': '┤', '└': '├', '┘': '┤', '├': '├', '┤': '┤', '┬': '┼', '┴': '┼' },
  '┌': { '─': '┬', '│': '├', '┐': '┬', '└': '├', '┘': '┼', '├': '├', '┤': '┼', '┬': '┬', '┴': '┼' },
  '┐': { '─': '┬', '│': '┤', '┌': '┬', '└': '┼', '┘': '┤', '├': '┼', '┤': '┤', '┬': '┬', '┴': '┼' },
  '└': { '─': '┴', '│': '├', '┌': '├', '┐': '┼', '┘': '┴', '├': '├', '┤': '┼', '┬': '┼', '┴': '┴' },
  '┘': { '─': '┴', '│': '┤', '┌': '┼', '┐': '┤', '└': '┴', '├': '┼', '┤': '┤', '┬': '┼', '┴': '┴' },
  '├': { '─': '┼', '│': '├', '┌': '├', '┐': '┼', '└': '├', '┘': '┼', '┤': '┼', '┬': '┼', '┴': '┼' },
  '┤': { '─': '┼', '│': '┤', '┌': '┼', '┐': '┤', '└': '┼', '┘': '┤', '├': '┼', '┬': '┼', '┴': '┼' },
  '┬': { '─': '┬', '│': '┼', '┌': '┬', '┐': '┬', '└': '┼', '┘': '┼', '├': '┼', '┤': '┼', '┴': '┼' },
  '┴': { '─': '┴', '│': '┼', '┌': '┼', '┐': '┼', '└': '┴', '┘': '┴', '├': '┼', '┤': '┼', '┬': '┼' },
}

export function mergeJunctions(c1: string, c2: string): string {
  return JUNCTION_MAP[c1]?.[c2] ?? c1
}

// ============================================================================
// Canvas merging — composite multiple canvases with offset
// ============================================================================

/** What a cell shows once `c` is drawn over `current`: junctions join, the first label text stays, anything else is overwritten. */
function mergedChar(current: string, c: string, useAscii: boolean): string {
  if (!useAscii && isJunctionChar(c) && isJunctionChar(current)) return mergeJunctions(current, c)
  // Don't overwrite existing label text with new label text: the first label wins
  if (isAlphanumeric(current) && isAlphanumeric(c)) return current
  return c
}

/** A drawn (non-space) character at a position. */
export interface DrawnCell { x: number; y: number; c: string }

/** The drawn cells of a canvas and the size it had (largest x and y, offset included): the size matters, later steps draw into its blank part. */
export interface DrawnCells { cells: DrawnCell[]; maxX: number; maxY: number }

/** The non-space characters of a canvas, column by column, shifted by `offset`, with the size of the canvas. */
export function drawnCells(canvas: Canvas, offset: DrawingCoord = { x: 0, y: 0 }): DrawnCells {
  const cells: DrawnCell[] = []
  for (let x = 0; x < canvas.length; x++) {
    const column = canvas[x]!
    for (let y = 0; y < column.length; y++) {
      if (column[y] !== ' ') cells.push({ x: x + offset.x, y: y + offset.y, c: column[y]! })
    }
  }
  const [maxX, maxY] = getCanvasSize(canvas)
  return { cells, maxX: maxX + offset.x, maxY: maxY + offset.y }
}

/**
 * Draw the cells of `layers` onto `base` in place, in order, with the rules of
 * mergeCanvases. The canvas first grows to the largest layer, like mergeCanvases.
 * Costs the number of cells, not the canvas size once per layer.
 */
export function mergeCellsInPlace(base: Canvas, layers: DrawnCells[], useAscii: boolean): void {
  const [baseX, baseY] = getCanvasSize(base)
  let maxX = baseX
  let maxY = baseY
  for (const layer of layers) {
    maxX = Math.max(maxX, layer.maxX)
    maxY = Math.max(maxY, layer.maxY)
  }
  if (maxX > baseX || maxY > baseY) increaseSize(base, maxX, maxY)
  for (const { cells } of layers) {
    for (const { x, y, c } of cells) base[x]![y] = mergedChar(base[x]![y]!, c, useAscii)
  }
}

/**
 * Merge overlay canvases onto a base canvas at the given offset.
 * Non-space characters in overlays overwrite the base.
 * When both characters are Unicode junction chars, they're merged intelligently.
 */
export function mergeCanvases(
  base: Canvas,
  offset: DrawingCoord,
  useAscii: boolean,
  ...overlays: Canvas[]
): Canvas {
  let [maxX, maxY] = getCanvasSize(base)
  for (const overlay of overlays) {
    const [oX, oY] = getCanvasSize(overlay)
    maxX = Math.max(maxX, oX + offset.x)
    maxY = Math.max(maxY, oY + offset.y)
  }

  const merged = mkCanvas(maxX, maxY)

  // Copy base
  for (let x = 0; x <= maxX; x++) {
    for (let y = 0; y <= maxY; y++) {
      if (x < base.length && y < base[0]!.length) {
        merged[x]![y] = base[x]![y]!
      }
    }
  }

  // Apply overlays
  for (const overlay of overlays) {
    for (let x = 0; x < overlay.length; x++) {
      for (let y = 0; y < overlay[0]!.length; y++) {
        const c = overlay[x]![y]!
        if (c !== ' ') {
          const mx = x + offset.x
          const my = y + offset.y
          merged[mx]![my] = mergedChar(merged[mx]![my]!, c, useAscii)
        }
      }
    }
  }

  return merged
}

// ============================================================================
// Canvas → picture conversion
// ============================================================================

/** The role of one canvas cell: whitespace and cells without a role are plain. */
function cellRole(char: string, role: Role | null | undefined): Role {
  return char === ' ' ? 'plain' : role ?? 'plain'
}

/** Adds text to a row, merging it into the last segment if the role is the same. */
function appendText(row: Segment[], text: string, role: Role): void {
  if (text === '') return
  const last = row[row.length - 1]
  if (last && last.role === role) last.text += text
  else row.push({ text, role })
}

/** One row of the canvas as segments, neighbours of the same role merged. */
function rowSegments(canvas: Canvas, roleCanvas: RoleCanvas, y: number, maxX: number): Segment[] {
  const row: Segment[] = []
  for (let x = 0; x <= maxX; x++) {
    const char = canvas[x]![y]!
    appendText(row, char, cellRole(char, roleCanvas[x]?.[y]))
  }
  return row
}

/**
 * Convert the canvas to a picture (row by row, left to right). The role
 * canvas says what each character is.
 */
export function canvasToPicture(canvas: Canvas, roleCanvas: RoleCanvas): Picture {
  const [maxX, maxY] = getCanvasSize(canvas)
  const picture: Picture = []
  for (let y = 0; y <= maxY; y++) {
    picture.push(rowSegments(canvas, roleCanvas, y, maxX))
  }
  return picture
}

// ============================================================================
// Canvas flips — used for BT and RL direction support.
//
// The ASCII renderer lays out graphs top-down (TD) or left-to-right (LR). For
// BT and RL direction, we flip the finished canvas and remap directional
// characters so arrows point the right way and corners are mirrored correctly.
// ============================================================================

/**
 * Characters that change meaning when the Y-axis is flipped.
 * Symmetric characters (─, │, ├, ┤, ┼) are unchanged.
 */
const VERTICAL_FLIP_MAP: Record<string, string> = {
  // Unicode arrows
  '▲': '▼', '▼': '▲',
  '◤': '◣', '◣': '◤',
  '◥': '◢', '◢': '◥',
  // ASCII arrows
  '^': 'v', 'v': '^',
  // Unicode corners
  '┌': '└', '└': '┌',
  '┐': '┘', '┘': '┐',
  // Unicode junctions (T-pieces flip vertically)
  '┬': '┴', '┴': '┬',
  // Box-start junctions (exit points from node boxes)
  '╵': '╷', '╷': '╵',
}

/**
 * Characters that change meaning when the X-axis is flipped.
 * Symmetric characters (─, │, ┬, ┴, ┼) are unchanged.
 */
const HORIZONTAL_FLIP_MAP: Record<string, string> = {
  // Arrows
  '►': '◄', '◄': '►',
  '>': '<', '<': '>',
  '◤': '◥', '◥': '◤',
  '◣': '◢', '◢': '◣',
  // Corners
  '┌': '┐', '┐': '┌',
  '└': '┘', '┘': '└',
  '╭': '╮', '╮': '╭',
  '╰': '╯', '╯': '╰',
  '╔': '╗', '╗': '╔',
  '╚': '╝', '╝': '╚',
  // Junctions
  '├': '┤', '┤': '├',
  // Box-start junctions (exit points from node boxes)
  '╶': '╴', '╴': '╶',
}

/**
 * Replace the directional characters of the canvas using `flipMap`. Cells
 * with the role 'text' are never remapped: a letter such as "v" is not an
 * arrowhead. Mutates the canvas in place.
 */
function remapDirectionalChars(canvas: Canvas, roleCanvas: RoleCanvas, flipMap: Record<string, string>): void {
  canvas.forEach((col, x) => {
    col.forEach((char, y) => {
      if (roleCanvas[x]?.[y] !== 'text') col[y] = flipMap[char] ?? char
    })
  })
}

/**
 * Flip the canvas vertically (mirror across the horizontal center).
 * Reverses row order within each column and remaps directional characters
 * (arrows, corners, junctions) so they point the correct way after flip.
 * Cells with the role 'text' are only moved, never remapped. The role canvas
 * is flipped along with it, after its roles were read at the old positions.
 *
 * Used to transform a TD-rendered canvas into BT output.
 * Mutates the canvas in place and returns it.
 */
export function flipCanvasVertically(canvas: Canvas, roleCanvas: RoleCanvas): Canvas {
  remapDirectionalChars(canvas, roleCanvas, VERTICAL_FLIP_MAP)
  canvas.forEach(col => col.reverse())
  roleCanvas.forEach(col => col.reverse())
  return canvas
}

/**
 * Flip the canvas horizontally (mirror across the vertical center), the way
 * flipCanvasVertically does, and use it to transform an LR-rendered canvas
 * into RL output.
 *
 * Text must stay readable, so after the mirror every run of 'text' cells is
 * written backwards again. A run is a stretch of text cells in one row. The
 * drawing gives the blanks inside a label the role 'text' too, so a label is
 * one run and its words keep their order. The role canvas is padded to the
 * canvas size first.
 * Mutates the canvas in place and returns it.
 */
export function flipCanvasHorizontally(canvas: Canvas, roleCanvas: RoleCanvas): Canvas {
  const [maxX, maxY] = getCanvasSize(canvas)
  increaseRoleCanvasSize(roleCanvas, maxX, maxY)
  remapDirectionalChars(canvas, roleCanvas, HORIZONTAL_FLIP_MAP)
  canvas.reverse()
  roleCanvas.reverse()
  for (let y = 0; y <= maxY; y++) {
    for (const [from, to] of textRuns(canvas, roleCanvas, y)) reverseRun(canvas, roleCanvas, y, from, to)
  }
  return canvas
}

/** The column ranges [from, to] of the text runs in row `y` (see flipCanvasHorizontally). */
function textRuns(canvas: Canvas, roleCanvas: RoleCanvas, y: number): Array<[number, number]> {
  const isText = (x: number) => roleCanvas[x]?.[y] === 'text'
  const runs: Array<[number, number]> = []
  for (let x = 0; x < canvas.length; x++) {
    if (!isText(x)) continue
    let to = x
    while (isText(to + 1)) to++
    runs.push([x, to])
    x = to
  }
  return runs
}

/** Write the cells of columns from..to in row `y` backwards, characters and roles. */
function reverseRun(canvas: Canvas, roleCanvas: RoleCanvas, y: number, from: number, to: number): void {
  reverseCells(canvas, y, from, to)
  reverseCells(roleCanvas, y, from, to)
}

/** Write the cells of columns from..to in row `y` of a grid backwards. */
function reverseCells<T>(grid: T[][], y: number, from: number, to: number): void {
  const cells = grid.slice(from, to + 1).map(col => col[y]!).reverse()
  cells.forEach((cell, i) => { grid[from + i]![y] = cell })
}

/**
 * Draw text string onto the canvas starting at the given coordinate.
 * By default, preserves existing non-space characters (labels don't overwrite each other).
 * Set forceOverwrite=true to always overwrite (for box content).
 */
export function drawText(
  canvas: Canvas,
  start: DrawingCoord,
  text: string,
  forceOverwrite = false
): void {
  increaseSize(canvas, start.x + text.length, start.y)
  for (let i = 0; i < text.length; i++) {
    const x = start.x + i
    const current = canvas[x]![start.y]!
    // Only write if target is empty or we're forcing overwrite
    if (forceOverwrite || current === ' ') {
      canvas[x]![start.y] = text[i]!
    }
  }
}

/**
 * Set the canvas size to fit all grid columns and rows.
 * Called after layout to ensure the canvas covers the full drawing area.
 * `offset` is the shift of the whole drawing (room for subgraph frames).
 */
export function setCanvasSizeToGrid(
  canvas: Canvas,
  columnWidth: Map<number, number>,
  rowHeight: Map<number, number>,
  offset: DrawingCoord = { x: 0, y: 0 },
): void {
  let maxX = offset.x
  let maxY = offset.y
  for (const w of columnWidth.values()) maxX += w
  for (const h of rowHeight.values()) maxY += h
  increaseSize(canvas, maxX - 1, maxY - 1)
}

/**
 * Set the role canvas size to match the grid dimensions.
 * Should be called alongside setCanvasSizeToGrid.
 */
export function setRoleCanvasSizeToGrid(
  roleCanvas: RoleCanvas,
  columnWidth: Map<number, number>,
  rowHeight: Map<number, number>,
  offset: DrawingCoord = { x: 0, y: 0 },
): void {
  let maxX = offset.x
  let maxY = offset.y
  for (const w of columnWidth.values()) maxX += w
  for (const h of rowHeight.values()) maxY += h
  increaseRoleCanvasSize(roleCanvas, maxX - 1, maxY - 1)
}
