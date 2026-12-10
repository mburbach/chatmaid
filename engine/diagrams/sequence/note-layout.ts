// ============================================================================
// Sequence diagram note layout
//
// Where a note sits relative to the lifelines it is attached to, and how much
// room it needs: notes make room instead of covering lifelines.
// ============================================================================

import type { Note, SequenceDiagram } from './types.js'
import { splitLines, maxLineWidth } from '../../core/multiline-draw.js'
import { spreadOverGaps } from './gap-spread.js'

/** Columns of border and padding around the text of a note (both sides together). */
const NOTE_CHROME = 4
/** Columns between a lifeline and the note box beside it. */
const NOTE_AIR = 1
/** Columns a box over two lifelines reaches past each of them: the border and one space. */
const OVER_REACH = 2
/** Empty columns between the left picture edge and a note box. */
const NOTE_EDGE = 1
/** Smallest distance from a lifeline to the nearest column of a neighbor's note box: air plus the lifeline. */
const NEIGHBOR_CLEARANCE = NOTE_AIR + 1

/** A note box with its position, ready to draw. */
export interface NoteBox {
  x: number
  y: number
  width: number
  height: number
  lines: string[]
}

/** Lifelines a note is attached to, as actor indexes. */
export interface NoteSpan {
  first: number
  last: number
}

/** Columns a note box reaches left of its first and right of its last lifeline. */
export interface NoteReach {
  left: number
  right: number
}

/** Width of the box for the text alone. */
function textWidth(note: Note): number {
  return maxLineWidth(note.text) + NOTE_CHROME
}

/** Only `over` spans several lifelines; `left of` belongs to the leftmost one, `right of` to the rightmost. */
export function noteSpan(note: Note, actorIdx: Map<string, number>): NoteSpan {
  const indexes = note.actorIds.map(id => actorIdx.get(id) ?? 0)
  const first = Math.min(...indexes)
  const last = Math.max(...indexes)
  if (note.position === 'left') return { first, last: first }
  if (note.position === 'right') return { first: last, last }
  return { first, last }
}

/** Reach of the box, independent of where the lifelines are. */
export function noteReach(note: Note, actorIdx: Map<string, number>): NoteReach {
  const width = textWidth(note)
  const { first, last } = noteSpan(note, actorIdx)
  if (note.position === 'left') return { left: width + NOTE_AIR, right: 0 }
  if (note.position === 'right') return { left: 0, right: width + NOTE_AIR }
  if (first !== last) return { left: OVER_REACH, right: OVER_REACH }
  const left = Math.floor(width / 2)
  return { left, right: width - 1 - left }
}

/** Box of a note below row 0, given the lifeline columns. */
export function noteBox(note: Note, actorIdx: Map<string, number>, lifelineX: number[]): NoteBox {
  const { first, last } = noteSpan(note, actorIdx)
  const lines = splitLines(note.text)
  const text = textWidth(note)
  let x: number
  let width = text
  if (note.position === 'left') {
    x = lifelineX[first]! - text - NOTE_AIR
  } else if (note.position === 'right') {
    x = lifelineX[last]! + NOTE_AIR + 1
  } else if (first === last) {
    x = lifelineX[first]! - Math.floor(text / 2)
  } else {
    // Over several lifelines the box reaches past the outer ones.
    x = lifelineX[first]! - OVER_REACH
    width = Math.max(text, lifelineX[last]! + OVER_REACH - x + 1)
  }
  return { x, y: 0, width, height: lines.length + 2, lines }
}

/**
 * Gaps between adjacent lifelines the notes need: the box of a note must not
 * touch a neighbor's lifeline, and a box over several lifelines must be wide
 * enough for its text. Entry g is the gap between lifeline g and g + 1.
 */
export function noteGaps(diagram: SequenceDiagram, actorIdx: Map<string, number>): number[] {
  const gaps: number[] = new Array(Math.max(diagram.actors.length - 1, 0)).fill(0)
  for (const note of diagram.notes) {
    const { first, last } = noteSpan(note, actorIdx)
    const reach = noteReach(note, actorIdx)
    if (first > 0 && reach.left > 0) gaps[first - 1] = Math.max(gaps[first - 1]!, reach.left + NEIGHBOR_CLEARANCE)
    if (last < gaps.length && reach.right > 0) gaps[last] = Math.max(gaps[last]!, reach.right + NEIGHBOR_CLEARANCE)
    if (note.position === 'over' && first !== last) {
      // The text needs the width between the two outer lifelines plus the reach on both sides.
      spreadOverGaps(gaps, first, last, textWidth(note) - 2 * OVER_REACH)
    }
  }
  return gaps
}

/** Smallest x of the first lifeline, so no note reaches past the left picture edge. */
export function noteEdgeMargin(diagram: SequenceDiagram, actorIdx: Map<string, number>): number {
  const reaches = diagram.notes.flatMap(note =>
    noteSpan(note, actorIdx).first === 0 ? [noteReach(note, actorIdx).left + NOTE_EDGE] : [])
  return Math.max(0, ...reaches)
}
