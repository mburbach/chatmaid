// ============================================================================
// ASCII renderer — notes beside states
//
// A note is a box with a dashed border (the dotted line characters of the
// edges) and its text, in the column that note-layout.ts gave it and centred
// on the box of its state (or the frame of its composite state). The notes
// left of the first column stand in a margin that is added to the canvas last.
// ============================================================================

import type { AsciiGraph, AsciiNote, NoteStack } from './graph-types.js'
import type { Role } from '../../core/picture.js'
import { setRole } from '../../core/canvas.js'
import { LINE_CHARS } from './draw-lines.js'
import { anchorSpan } from './note-anchor.js'
import { gridToDrawingCoord } from './grid-coords.js'
import { MARGIN_COLUMN, NOTE_GAP, noteHeight, noteWidth, stackHeight, stackWidth } from './note-layout.js'

/** Where the left edge of the notes of a stack lies, as seen from the room they stand in. */
interface Room {
  /** Left end of the room. */
  start: number
  width: number
}

/** The characters of the border of a note. */
function borderChars(useAscii: boolean) {
  const pick = (ascii: string, unicode: string) => (useAscii ? ascii : unicode)
  return {
    h: LINE_CHARS.dotted.h[useAscii ? 'ascii' : 'unicode'],
    v: LINE_CHARS.dotted.v[useAscii ? 'ascii' : 'unicode'],
    tl: pick('+', '┌'), tr: pick('+', '┐'), bl: pick('+', '└'), br: pick('+', '┘'),
  }
}

/** Write one character with its role, growing the canvas where needed. */
function put(graph: AsciiGraph, x: number, y: number, char: string, role: Role): void {
  while (graph.canvas.length <= x) graph.canvas.push(Array.from({ length: graph.canvas[0]?.length ?? 0 }, () => ' '))
  const column = graph.canvas[x]!
  while (column.length <= y) column.push(' ')
  column[y] = char
  setRole(graph.roleCanvas, x, y, role)
}

/** The box of one note with its top left corner at (x, y). The blanks inside count as text, so the text of a row stays one run. */
function drawNote(graph: AsciiGraph, note: AsciiNote, x: number, y: number): void {
  const chars = borderChars(graph.config.useAscii)
  const width = noteWidth(note)
  const height = noteHeight(note)
  const rowChars = (row: number): string[] => {
    if (row === 0) return [chars.tl, ...Array(width - 2).fill(chars.h), chars.tr]
    if (row === height - 1) return [chars.bl, ...Array(width - 2).fill(chars.h), chars.br]
    const text = ` ${note.lines[row - 1]!} `.padEnd(width - 2)
    return [chars.v, ...text, chars.v]
  }
  for (let row = 0; row < height; row++) {
    rowChars(row).forEach((char, i) => {
      const isBorder = row === 0 || row === height - 1 || i === 0 || i === width - 1
      put(graph, x + i, y + row, char, isBorder ? 'border' : 'text')
    })
  }
}

/** Where the notes of a stack start from the left, so they sit against the state: left aligned on the right side, right aligned on the left. */
function noteX(stack: NoteStack, note: AsciiNote, room: Room): number {
  return stack.side === 'right' ? room.start + NOTE_GAP : room.start + room.width - NOTE_GAP - noteWidth(note)
}

/** The row of the first note: just above a straight edge, else the stack is centred on the box of the state. */
function stackTop(graph: AsciiGraph, stack: NoteStack): number {
  if (stack.edgeRow !== undefined) return gridToDrawingCoord(graph, { x: 0, y: stack.edgeRow }).y - stackHeight(stack)
  const { top, height } = anchorSpan(stack.anchor)
  return top + Math.max(0, Math.floor((height - stackHeight(stack)) / 2))
}

/** Draw the notes of a stack one under the other. */
function drawStack(graph: AsciiGraph, stack: NoteStack, room: Room): void {
  let y = stackTop(graph, stack)
  for (const note of stack.notes) {
    drawNote(graph, note, noteX(stack, note, room), y)
    y += noteHeight(note) + 1
  }
}

/** Left end and width of the grid column. */
function columnRoom(graph: AsciiGraph, column: number): Room {
  let start = 0
  for (let c = 0; c < column; c++) start += graph.columnWidth.get(c) ?? 0
  return { start, width: graph.columnWidth.get(column) ?? 0 }
}

/** Draw the notes that stand in a column of the grid. Run before the edge labels, which keep off what is drawn. */
export function drawNotes(graph: AsciiGraph): void {
  for (const stack of graph.noteStacks.filter(s => s.column !== MARGIN_COLUMN)) {
    drawStack(graph, stack, columnRoom(graph, stack.column))
  }
}

/** Width of the margin the notes left of the first column need; 0 if there are none. */
function marginWidth(stacks: NoteStack[]): number {
  return stacks.length === 0 ? 0 : Math.max(...stacks.map(stackWidth)) + NOTE_GAP
}

/** Push everything on the canvas to the right by `width` characters, and the boxes of the nodes with it. */
function makeMargin(graph: AsciiGraph, width: number): void {
  const rows = graph.canvas[0]?.length ?? 0
  graph.canvas.unshift(...Array.from({ length: width }, () => Array.from({ length: rows }, () => ' ')))
  graph.roleCanvas.unshift(...Array.from({ length: width }, () => Array.from({ length: rows }, () => null)))
  for (const node of graph.nodes) if (node.drawingCoord) node.drawingCoord.x += width
}

/** Draw the notes left of the first column, in a margin made for them. Run last: it moves the canvas. */
export function drawMarginNotes(graph: AsciiGraph): void {
  const stacks = graph.noteStacks.filter(s => s.column === MARGIN_COLUMN)
  const width = marginWidth(stacks)
  if (width === 0) return
  makeMargin(graph, width)
  for (const stack of stacks) drawStack(graph, stack, { start: 0, width })
}
