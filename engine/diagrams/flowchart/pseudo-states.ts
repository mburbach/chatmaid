// ============================================================================
// ASCII renderer — compact state pseudo-states
//
// Start and end of a state diagram as small boxes
// (╭───╮ │ ● │ ╰───╯ and ╔═══╗ ║ ◎ ║ ╚═══╝) instead of a box over the whole
// column width with ● in the corners. The small box sits in the middle of the
// cell. Where an edge touches the cell, a line stub leads from the small box
// to the cell border. Runs after the edges are drawn, because only then it is
// known on which sides edges touch.
// ============================================================================

import type { Canvas } from '../../core/types.js'
import type { AsciiGraph, AsciiNode } from './graph-types.js'
import type { Role } from '../../core/picture.js'
import { setRole } from '../../core/canvas.js'
import { gridToDrawingCoord } from './grid-coords.js'
import { stateStartRenderer, stateEndRenderer, stateChoiceRenderer } from './shapes/state.js'
import { isCompactState } from './compact-state.js'

/** The cell of a pseudo-state: its top-left corner, size and center. */
interface Cell {
  ox: number
  oy: number
  w: number
  h: number
  cx: number
  cy: number
}

/** The sides of the cell on which an edge touches from outside. */
interface Touches {
  up: boolean
  down: boolean
  left: boolean
  right: boolean
}

/** Cell of a pseudo-state node, or null if it is not drawn or too small to compact. */
function pseudoStateCell(graph: AsciiGraph, node: AsciiNode): Cell | null {
  if (!isCompactState(node)) return null
  if (!node.drawingCoord || !node.drawing) return null
  const w = node.drawing.length - 1
  const h = (node.drawing[0]?.length ?? 1) - 1
  if (w < 4 || h < 2) return null
  const ox = node.drawingCoord.x
  const oy = node.drawingCoord.y
  // The middle lines of the block, where the edges dock: a box widened on one side only is no longer centred on them
  const middle = gridToDrawingCoord(graph, { x: node.gridCoord!.x + graph.block.middle, y: node.gridCoord!.y + graph.block.middle })
  return { ox, oy, w, h, cx: middle.x, cy: middle.y }
}

/** Whether an edge (not a box or frame border) is drawn at (x, y). */
function edgeAt(graph: AsciiGraph, x: number, y: number): boolean {
  if (x < 0 || y < 0 || (graph.canvas[x]?.[y] ?? ' ') === ' ') return false
  return graph.roleCanvas[x]?.[y] !== 'border'
}

/** Sides of the cell on which an edge touches from outside. */
function findTouches(graph: AsciiGraph, c: Cell): Touches {
  return {
    up: edgeAt(graph, c.cx, c.oy - 1),
    down: edgeAt(graph, c.cx, c.oy + c.h + 1),
    left: edgeAt(graph, c.ox - 1, c.cy),
    right: edgeAt(graph, c.ox + c.w + 1, c.cy),
  }
}

/** Blank the whole cell, characters and roles. */
function clearCell(graph: AsciiGraph, c: Cell): void {
  for (let x = c.ox; x <= c.ox + c.w; x++) {
    for (let y = c.oy; y <= c.oy + c.h; y++) {
      graph.canvas[x]![y] = ' '
      graph.roleCanvas[x]![y] = null
    }
  }
}

/** Write one character with its role, ignoring positions outside the canvas. */
function put(graph: AsciiGraph, x: number, y: number, ch: string, role: Role): void {
  const canvas = graph.canvas
  if (x < 0 || y < 0 || x >= canvas.length || y >= (canvas[0]?.length ?? 0)) return
  canvas[x]![y] = ch
  setRole(graph.roleCanvas, x, y, role)
}

/** The drawing of the small box of a pseudo-state, centred on the middle of the cell. */
function smallBox(graph: AsciiGraph, node: AsciiNode): Canvas {
  const renderer = node.shape === 'state-start' ? stateStartRenderer : node.shape === 'state-choice' ? stateChoiceRenderer : stateEndRenderer
  const options = { useAscii: graph.config.useAscii, padding: 0 }
  return renderer.render('', renderer.getDimensions('', options), options)
}

/** The top-left corner of the small box, which stands centred on (cx, cy). */
function smallBoxCorner(small: Canvas, cx: number, cy: number): { x: number; y: number } {
  return { x: cx - Math.floor(small.length / 2), y: cy - Math.floor((small[0]?.length ?? 0) / 2) }
}

/** Draw the small box in the middle of the cell. */
function drawSmallBox(graph: AsciiGraph, node: AsciiNode, c: Cell): void {
  const small = smallBox(graph, node)
  const corner = smallBoxCorner(small, c.cx, c.cy)
  const isFrame = (ch: string) => !/^[●◎◇*?]$/.test(ch)
  for (let x = 0; x < small.length; x++) {
    for (let y = 0; y < (small[0]?.length ?? 0); y++) {
      const ch = small[x]![y]!
      if (ch !== ' ') put(graph, corner.x + x, corner.y + y, ch, isFrame(ch) ? 'border' : 'text')
    }
  }
}

/** One side of the cell: the cell outside it, the direction towards the small box, and the cells of the stub. */
interface Side {
  touched: boolean
  outside: { x: number; y: number }
  /** The cell behind `outside`, further away from the small box. */
  beyond: { x: number; y: number }
  stub: { x: number; y: number }[]
  line: string
}

/** The four sides of the cell. */
function sidesOf(graph: AsciiGraph, c: Cell, touches: Touches): Side[] {
  const vLine = graph.config.useAscii ? '|' : '│'
  const hLine = graph.config.useAscii ? '-' : '─'
  const column = (x: number, from: number, to: number) => range(from, to).map(y => ({ x, y }))
  const row = (y: number, from: number, to: number) => range(from, to).map(x => ({ x, y }))
  return [
    { touched: touches.up, outside: { x: c.cx, y: c.oy - 1 }, beyond: { x: c.cx, y: c.oy - 2 }, stub: column(c.cx, c.oy, c.cy - 2), line: vLine },
    { touched: touches.down, outside: { x: c.cx, y: c.oy + c.h + 1 }, beyond: { x: c.cx, y: c.oy + c.h + 2 }, stub: column(c.cx, c.cy + 2, c.oy + c.h).reverse(), line: vLine },
    { touched: touches.left, outside: { x: c.ox - 1, y: c.cy }, beyond: { x: c.ox - 2, y: c.cy }, stub: row(c.cy, c.ox, c.cx - 3), line: hLine },
    { touched: touches.right, outside: { x: c.ox + c.w + 1, y: c.cy }, beyond: { x: c.ox + c.w + 2, y: c.cy }, stub: row(c.cy, c.cx + 3, c.ox + c.w).reverse(), line: hLine },
  ]
}

/** The integers from `from` to `to`, both included; none if `to` is less. */
function range(from: number, to: number): number[] {
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i)
}

/**
 * Draw the line stubs from the small box to the cell border, on the touched
 * sides. An arrowhead (or end mark) that stands on the cell border moves to
 * the end of the stub, so it sits right at the small box.
 */
function drawStubs(graph: AsciiGraph, c: Cell, touches: Touches): void {
  for (const side of sidesOf(graph, c, touches).filter(s => s.touched)) {
    const mark = graph.canvas[side.outside.x]?.[side.outside.y]
    // The line that continues behind the mark must be an edge too, else the line would end in blank space
    const marked = graph.roleCanvas[side.outside.x]?.[side.outside.y] === 'arrow' && mark !== undefined
      && edgeAt(graph, side.beyond.x, side.beyond.y)
    for (const cell of side.stub) put(graph, cell.x, cell.y, side.line, 'line')
    const next = side.stub.at(-1)
    if (!marked || !next) continue
    put(graph, side.outside.x, side.outside.y, side.line, 'line')
    put(graph, next.x, next.y, mark, 'arrow')
  }
}

/** Replace the start and end pseudo-state boxes of a state diagram by small boxes. */
export function compactPseudoStates(graph: AsciiGraph): void {
  for (const node of graph.nodes) {
    const cell = pseudoStateCell(graph, node)
    if (!cell) continue
    const touches = findTouches(graph, cell)
    clearCell(graph, cell)
    drawSmallBox(graph, node, cell)
    drawStubs(graph, cell, touches)
  }
}

/**
 * After the BT flip (see direction-flip.ts) the small boxes stand upside down:
 * the flip reverses the rows but has no mirrored form for ╭ ╰ ╔ ╚. Their top
 * and bottom rows are swapped back (the rows of the box mirrored again). `canvasHeight` is the height of the canvas
 * before the flip, the cells are taken from the TD drawing.
 */
export function unflipPseudoStates(graph: AsciiGraph, canvasHeight: number): void {
  for (const node of graph.nodes) {
    const cell = pseudoStateCell(graph, node)
    if (!cell) continue
    const small = smallBox(graph, node)
    const corner = smallBoxCorner(small, cell.cx, canvasHeight - 1 - cell.cy)
    const height = small[0]?.length ?? 0
    for (let x = corner.x; x < corner.x + small.length; x++) {
      for (let dy = 0; dy < Math.floor(height / 2); dy++) swapCells(graph, x, corner.y + dy, corner.y + height - 1 - dy)
    }
  }
}

/** Swap the characters and roles of two cells in one column. */
function swapCells(graph: AsciiGraph, x: number, y1: number, y2: number): void {
  const chars = graph.canvas[x]
  const roles = graph.roleCanvas[x]
  if (!chars || !roles) return
  ;[chars[y1], chars[y2]] = [chars[y2]!, chars[y1]!]
  ;[roles[y1], roles[y2]] = [roles[y2] ?? null, roles[y1] ?? null]
}
