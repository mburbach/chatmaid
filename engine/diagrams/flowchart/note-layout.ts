// ============================================================================
// ASCII renderer — room for the notes beside states
//
// A note stands in the grid column beside its state, in the rows of the
// state's box, so it covers no other box. The column gets the width of the
// note and the cells of that column in the rows of the block are reserved, so
// no edge runs through the note. Notes of one side stack top to bottom, and
// the box of the state grows if the stack is taller than the box.
// If an edge between the state and its neighbour crosses that column (see
// note-edge-row.ts), the edge keeps its row: only the rows above it are
// reserved, the notes stand above the edge, and the box grows to hold them.
// A state with a note on the left of the first column has no column there:
// its notes stand in an extra margin (see draw-notes.ts).
// A state inside a composite state has its column in the padding line of the
// frame, which grows to hold the note. A note at a composite state stands in
// the column outside its frame, centred on the frame (see frame-notes.ts).
// A note that cannot get such a place (no free column) is not drawn and the
// caller is told.
// ============================================================================

import type { AsciiGraph, AsciiNote, AsciiNode, NoteAnchor, NoteStack } from './graph-types.js'
import { anchorColumns, anchorLabel, anchorRows, enclosingFrames, isFrameAnchor } from './note-anchor.js'
import { EMPTY_STYLE, gridKey } from './graph-types.js'
import type { SizeRequests } from './grid-size-requests.js'
import { offsetInLine } from './grid-coords.js'
import { straightEdgeRow } from './note-edge-row.js'
import { clip } from '../../core/clip.js'

/** Blank characters between a state and its note, and between the note and what lies behind it. */
export const NOTE_GAP = 2
/** Border and one blank on each side of the text. */
const NOTE_SIDE_PADDING = 2 + 2
/** The column of the stacks left of the first column of the grid. */
export const MARGIN_COLUMN = -1

/** Width of the drawn note, border included. */
export function noteWidth(note: AsciiNote): number {
  return Math.max(...note.lines.map(line => [...line].length)) + NOTE_SIDE_PADDING
}

/** Height of the drawn note, border included. */
export function noteHeight(note: AsciiNote): number {
  return note.lines.length + 2
}

/** Height of a stack: its notes with one blank row between. */
export function stackHeight(stack: NoteStack): number {
  return stack.notes.reduce((sum, note) => sum + noteHeight(note), 0) + stack.notes.length - 1
}

/** Width of the widest note of the stack. */
export function stackWidth(stack: NoteStack): number {
  return Math.max(...stack.notes.map(noteWidth))
}

/** The notes by state and side, in the order of the source. */
function stackNotes(notes: AsciiNote[]): NoteStack[] {
  const stacks: NoteStack[] = []
  for (const note of notes) {
    // By the anchor itself: a frame and a state may carry the same name
    let stack = stacks.find(s => s.anchor === note.anchor && s.side === note.side)
    if (!stack) stacks.push(stack = { anchor: note.anchor, side: note.side, notes: [], column: MARGIN_COLUMN })
    stack.notes.push(note)
  }
  return stacks
}

/** The grid column beside the anchor, or MARGIN_COLUMN where the grid has none. */
function columnBeside(graph: AsciiGraph, stack: NoteStack): number {
  const columns = anchorColumns(graph, stack.anchor)
  return stack.side === 'right' ? columns.last + 1 : Math.max(columns.first - 1, MARGIN_COLUMN)
}

/**
 * Whether the column beside the anchor lies in a frame that is in the way: one
 * that does not enclose the anchor, or the frame lines of one that does.
 */
function frameInTheWay(graph: AsciiGraph, stack: NoteStack, rows: number[]): boolean {
  const enclosing = enclosingFrames(graph, stack.anchor)
  return graph.frames.allRects().some(rect => {
    if (rect.frame === stack.anchor) return false
    const inColumn = stack.column >= rect.x0 && stack.column <= rect.x1
    const inside = stack.column > rect.x0 && stack.column < rect.x1
    if (enclosing.includes(rect.frame)) return inColumn && !inside
    return inColumn && rows.some(y => y >= rect.y0 && y <= rect.y1)
  })
}

/** Why the stack cannot stand beside its state, or undefined if it can. */
function obstacleFor(graph: AsciiGraph, stack: NoteStack): string | undefined {
  if (stack.column === MARGIN_COLUMN) return undefined
  const rows = anchorRows(graph, stack.anchor)
  if (frameInTheWay(graph, stack, rows)) return 'the place beside the state lies in a frame'
  if (rows.some(y => graph.grid.has(gridKey({ x: stack.column, y })))) return 'the place beside the state is taken'
  return undefined
}

/** The occupant that holds the reserved cells: the state itself, or a stand-in for a frame. */
function keeperFor(anchor: NoteAnchor): AsciiNode {
  const base: AsciiNode = isFrameAnchor(anchor)
    ? { name: anchor.id, displayLabel: anchor.name, shape: 'rectangle', index: -1, gridCoord: null, drawingCoord: null, drawing: null, drawn: false, styleClassName: '', styleClass: EMPTY_STYLE }
    : anchor
  return { ...base, name: `note of ${anchor.name}` }
}

/** The rows of the column the note takes: those of the anchor, above the row of a straight edge. */
function noteRows(graph: AsciiGraph, stack: NoteStack): number[] {
  const rows = anchorRows(graph, stack.anchor)
  return stack.edgeRow === undefined ? rows : rows.filter(y => y < stack.edgeRow!)
}

/** Keep the cells beside the anchor for the note, so no edge is routed through them. */
function reserveCells(graph: AsciiGraph, stack: NoteStack): void {
  if (stack.column === MARGIN_COLUMN) return
  const keeper = keeperFor(stack.anchor)
  for (const y of noteRows(graph, stack)) graph.grid.set(gridKey({ x: stack.column, y }), keeper)
}

/** Whether the anchor is in the grid: a composite state that got no frame has no place for a note. Tells the caller if not. */
function hasPlace(graph: AsciiGraph, stack: NoteStack): boolean {
  const placed = !isFrameAnchor(stack.anchor) || graph.frames.rectOf(stack.anchor) !== undefined
  if (!placed) graph.config.onWarning?.(`The note on "${clip(anchorLabel(stack.anchor))}" is not drawn: the composite state is not drawn as a frame.`)
  return placed
}

/**
 * Decide which notes get drawn and reserve their cells. Runs once the nodes
 * and frame lines are in the grid and before the edges are routed. All stacks
 * are checked before any cells are reserved, so two stacks may share a column.
 */
export function planNotes(graph: AsciiGraph): void {
  const stacks = stackNotes(graph.notes).filter(stack => hasPlace(graph, stack))
  for (const stack of stacks) stack.column = columnBeside(graph, stack)
  graph.noteStacks = stacks.filter(stack => {
    const obstacle = obstacleFor(graph, stack)
    if (obstacle) graph.config.onWarning?.(`The note on "${clip(anchorLabel(stack.anchor))}" is not drawn: ${obstacle}.`)
    return obstacle === undefined
  })
  for (const stack of graph.noteStacks) {
    if (stack.column !== MARGIN_COLUMN) stack.edgeRow = straightEdgeRow(graph, stack)
    reserveCells(graph, stack)
  }
}

/** Width a column needs for the stacks that stand in it: both sides side by side, with the gaps. */
function widthNeeded(stacks: NoteStack[]): number {
  const widest = (side: NoteStack['side']) => Math.max(0, ...stacks.filter(s => s.side === side).map(stackWidth))
  const sides = new Set(stacks.map(s => s.side)).size
  return widest('left') + widest('right') + NOTE_GAP * (sides + 1)
}

/** Ask for the column widths and row heights the notes need. */
export function requestNoteRoom(graph: AsciiGraph, requests: SizeRequests): void {
  const columns = new Set(graph.noteStacks.map(stack => stack.column).filter(column => column !== MARGIN_COLUMN))
  for (const column of columns) {
    requests.request('x', column, widthNeeded(graph.noteStacks.filter(stack => stack.column === column)), 'note')
  }
  for (const stack of graph.noteStacks) {
    if (isFrameAnchor(stack.anchor)) continue
    if (stack.edgeRow === undefined) requestMiddleRoom(graph, requests, stack, stack.anchor)
    else requestRoomAboveLine(graph, requests, stack)
  }
}

/** The middle row holds the text of the state with a blank row above and below, which the box has besides. */
function requestMiddleRoom(graph: AsciiGraph, requests: SizeRequests, stack: NoteStack, state: AsciiNode): void {
  requests.request('y', state.gridCoord!.y + graph.block.middle, stackHeight(stack) - 2, 'note')
}

/** With a straight edge on the middle line, the stack stands above it: the row above the middle grows by what is missing. */
function requestRoomAboveLine(graph: AsciiGraph, requests: SizeRequests, stack: NoteStack): void {
  const middleRow = stack.edgeRow!
  const above = middleRow - 1
  const room = requests.height(above) + offsetInLine(requests.height(middleRow), undefined)
  const missing = stackHeight(stack) - room
  if (missing > 0) requests.request('y', above, requests.height(above) + missing, 'note')
}
