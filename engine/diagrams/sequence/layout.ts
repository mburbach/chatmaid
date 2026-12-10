// ============================================================================
// Sequence diagram layout
//
// Works out where everything goes: lifeline columns, rows of messages,
// blocks, dividers and notes, and the size of the drawing. Nothing is drawn
// here; the result is a SequenceLayout for the draw functions.
//
// Columns come from the widest labels, rows are stacked top to bottom.
// ============================================================================

import type { SequenceDiagram } from './types.js'
import { maxLineWidth, lineCount } from '../../core/multiline-draw.js'
import {
  computeNesting, computeExtent, blockTitleLines, dividerLines, rowCount, inheritEmptySpans, blockLeftReach, blockSpan, messageDepth, selfTextReach, BLOCK_PADDING,
  type BlockNesting, type BlockExtent, type BlockSpan,
} from './block-layout.js'
import { noteBox, noteGaps, noteEdgeMargin, type NoteBox } from './note-layout.js'
import { spreadOverGaps } from './gap-spread.js'
import { actorBoxWidth, actorBoxHeight } from './actor-box.js'
import { boxSpans, boxGaps, boxEdgeMargin, boxFrames, type BoxFrame } from './box-layout.js'

export type { NoteBox, BoxFrame }

/** Empty columns left of the outermost block frame. */
const EDGE_GAP = 2
/** Columns from a block frame to a lifeline it does not enclose: the gap plus the lifeline itself. */
const FRAME_CLEARANCE = EDGE_GAP + 1

/** Row of the top frame line of boxes, above the header boxes. */
const FRAME_TOP_ROWS = 1

/** Vertical positions of the blocks, indexed by block. */
interface BlockRows {
  topY: Array<number | undefined>
  bottomY: Array<number | undefined>
  /** dividerY[b][d] is the row of divider d of block b. */
  dividerY: Array<Array<number | undefined>>
}

/** Where the box and the lifeline of one actor are. */
export interface ActorSpan {
  /** Row of the top edge of the header box (the box of a created actor stands further down). */
  boxY: number
  /** Row of the bottom edge of that box, where the lifeline begins. */
  boxBottomY: number
  /** Last row of the lifeline. */
  lifelineEndY: number
  /** Row of the cross that ends a destroyed actor, undefined for a lifeline that runs to the footer. */
  destroyY?: number
}

export interface SequenceLayout {
  actorIdx: Map<string, number>
  /** X column of each lifeline. */
  lifelineX: number[]
  /** Height of the actor boxes (the tallest one). */
  boxHeight: number
  /** Row of the top edge of the header boxes: 1 below the frames of boxes, else 0. */
  headY: number
  /** Frames around the header boxes of `box` groups. */
  boxFrames: BoxFrame[]
  /** Box and lifeline of each actor. */
  actorSpans: ActorSpan[]
  /** Row of the footer boxes. */
  footerY: number
  /** Size of the drawing. */
  width: number
  height: number
  /** Rows of each message: its label (first line) and its arrow. */
  labelY: number[]
  arrowY: number[]
  notes: NoteBox[]
  nesting: BlockNesting
  extent: BlockExtent
  rows: BlockRows
}

/** Height of the tallest box among the actors that have one in the row in question (at least 3). */
function tallestBox(diagram: SequenceDiagram, boxHeights: number[], drawn: (actor: SequenceDiagram['actors'][number]) => boolean): number {
  return Math.max(...boxHeights.filter((_, i) => drawn(diagram.actors[i]!)), 3)
}

export function computeLayout(diagram: SequenceDiagram): SequenceLayout {
  const actorIdx = new Map<string, number>()
  diagram.actors.forEach((a, i) => actorIdx.set(a.id, i))
  const boxWidths = diagram.actors.map(a => actorBoxWidth(a.label))
  const halfBox = boxWidths.map(w => Math.ceil(w / 2))
  const boxHeights = diagram.actors.map(a => actorBoxHeight(a.label))
  const boxHeight = tallestBox(diagram, boxHeights, actor => actor.createdAt === undefined)
  const footerHeight = tallestBox(diagram, boxHeights, actor => actor.destroyedAt === undefined)

  const nesting = computeNesting(diagram.blocks)
  const ownSpans = diagram.blocks.map(block => blockSpan(diagram, actorIdx, block))
  const spans = inheritEmptySpans(diagram, actorIdx, ownSpans, nesting)
  const frameSpans = boxSpans(diagram, actorIdx, boxWidths)
  const frameSpace = { gaps: boxGaps(frameSpans, boxWidths), margin: boxEdgeMargin(frameSpans, boxWidths) }
  const lifelineX = computeLifelineX(diagram, actorIdx, halfBox, frameSpace, nesting, spans)
  const headY = diagram.boxes.length > 0 ? FRAME_TOP_ROWS : 0
  const vertical = computeRows(diagram, actorIdx, lifelineX, boxHeights, { head: boxHeight, footer: footerHeight }, headY)
  const frames = boxFrames(frameSpans, lifelineX, boxWidths)
  const extent = computeExtent(diagram, spans, lifelineX, nesting)
  const width = computeWidth(diagram, actorIdx, lifelineX, halfBox, vertical.notes, extent, frames)
  return {
    actorIdx, lifelineX, boxHeight, headY, boxFrames: frames, actorSpans: vertical.actorSpans, footerY: vertical.footerY, width, height: vertical.height,
    labelY: vertical.labelY, arrowY: vertical.arrowY, notes: vertical.notes, nesting, extent, rows: vertical.rows,
  }
}

// ---- Horizontal: lifeline columns ----

/**
 * Minimum gap between adjacent lifelines from the labels of messages between
 * actors. A message across several actors spreads the width it needs over all
 * its gaps. A message that creates an actor ends at the box of that actor,
 * which takes half its width out of the gap.
 */
function adjacentGaps(diagram: SequenceDiagram, actorIdx: Map<string, number>, halfBox: number[]): number[] {
  const gaps: number[] = new Array(Math.max(diagram.actors.length - 1, 0)).fill(0)
  diagram.messages.forEach((msg, m) => {
    const fi = actorIdx.get(msg.from)!
    const ti = actorIdx.get(msg.to)!
    if (fi === ti) return
    const lo = Math.min(fi, ti)
    const hi = Math.max(fi, ti)
    // Required width = max line width + arrow decorations
    const boxReach = diagram.actors[ti]!.createdAt === m ? halfBox[ti]! : 0
    spreadOverGaps(gaps, lo, hi, maxLineWidth(msg.label) + 4 + boxReach)
  })
  return gaps
}

/**
 * Distance a self-message needs to the next lifeline: its label, then the
 * same padding as inside a block frame, plus room for the blocks around it.
 */
function selfMessageGaps(diagram: SequenceDiagram, actorIdx: Map<string, number>): number[] {
  const gaps: number[] = new Array(Math.max(diagram.actors.length - 1, 0)).fill(0)
  diagram.messages.forEach((msg, m) => {
    const i = actorIdx.get(msg.from)!
    if (i !== actorIdx.get(msg.to) || i >= gaps.length) return
    // Each block around the message takes 2 more columns for its border.
    const needed = selfTextReach(msg.label) + BLOCK_PADDING - 1 + 2 * messageDepth(diagram.blocks, m)
    gaps[i] = Math.max(gaps[i]!, needed)
  })
  return gaps
}

/**
 * Gap each block needs left of its first lifeline, so its frame keeps
 * FRAME_CLEARANCE columns from the lifeline before it. Entry g is the gap
 * between lifeline g and g + 1.
 */
function leftFrameGaps(spans: BlockSpan[], nesting: BlockNesting, lifelines: number): number[] {
  const gaps: number[] = new Array(Math.max(lifelines - 1, 0)).fill(0)
  spans.forEach((span, b) => {
    if (span.first > 0) gaps[span.first - 1] = Math.max(gaps[span.first - 1]!, blockLeftReach(nesting, b, span) + FRAME_CLEARANCE)
  })
  return gaps
}

/** Left margin the blocks around the first lifeline need, 0 if there are none. */
function firstLifelineMargin(spans: BlockSpan[], nesting: BlockNesting): number {
  const margins = spans.flatMap((span, b) => (span.first === 0 ? [blockLeftReach(nesting, b, span) + EDGE_GAP] : []))
  return Math.max(0, ...margins)
}

/**
 * Smallest x for lifeline i so the frames of blocks ending at lifeline i - 1
 * keep FRAME_CLEARANCE columns from it. The frames are as wide as their
 * titles, divider labels and inner blocks make them.
 */
function rightFrameLimit(diagram: SequenceDiagram, spans: BlockSpan[], nesting: BlockNesting, x: number[], i: number): number {
  const ending = spans.flatMap((span, b) => (span.last === i - 1 ? [b] : []))
  if (ending.length === 0) return 0
  const extent = computeExtent(diagram, spans, x, nesting)
  return Math.max(...ending.map(b => extent.right[b]! + FRAME_CLEARANCE))
}

/** Lifeline x-positions, greedy left to right. */
function computeLifelineX(
  diagram: SequenceDiagram,
  actorIdx: Map<string, number>,
  halfBox: number[],
  frameSpace: { gaps: number[]; margin: number },
  nesting: BlockNesting,
  spans: BlockSpan[],
): number[] {
  const gaps = adjacentGaps(diagram, actorIdx, halfBox)
  const selfGaps = selfMessageGaps(diagram, actorIdx)
  const leftGaps = leftFrameGaps(spans, nesting, diagram.actors.length)
  const noteSpace = noteGaps(diagram, actorIdx)
  const x: number[] = [Math.max(halfBox[0]!, firstLifelineMargin(spans, nesting), noteEdgeMargin(diagram, actorIdx), frameSpace.margin)]
  for (let i = 1; i < diagram.actors.length; i++) {
    const gap = Math.max(halfBox[i - 1]! + halfBox[i]! + 2, gaps[i - 1]! + 2, selfGaps[i - 1]!, leftGaps[i - 1]!, noteSpace[i - 1]!, frameSpace.gaps[i - 1]!, 10)
    x[i] = x[i - 1]! + gap
    x[i] = Math.max(x[i]!, rightFrameLimit(diagram, spans, nesting, x, i))
  }
  return x
}

// ---- Vertical: rows ----

interface Rows {
  actorSpans: ActorSpan[]
  labelY: number[]
  arrowY: number[]
  notes: NoteBox[]
  rows: BlockRows
  footerY: number
  height: number
}

/** Something that takes rows between two messages, in source order. */
type GapItem =
  | { seq: number; kind: 'open'; b: number; rows: number }
  | { seq: number; kind: 'divider'; b: number; d: number; rows: number }
  | { seq: number; kind: 'close'; b: number }
  | { seq: number; kind: 'note'; note: SequenceDiagram['notes'][number] }

/**
 * Everything between two messages in source order, by gap: gap m lies before
 * message m (m = messages.length for the end of the diagram). It holds the
 * blocks closing after message m - 1, the blocks opening and the dividers at
 * m, and the notes in between.
 */
function itemsByGap(diagram: SequenceDiagram): Map<number, GapItem[]> {
  const gaps = new Map<number, GapItem[]>()
  const add = (gap: number, item: GapItem) => gaps.set(gap, [...(gaps.get(gap) ?? []), item])
  diagram.blocks.forEach((block, b) => {
    add(block.endIndex + 1, { seq: block.endSeq, kind: 'close', b })
    add(block.startIndex, { seq: block.openSeq, kind: 'open', b, rows: rowCount(blockTitleLines(block)) })
    block.dividers.forEach((divider, d) => add(divider.index, { seq: block.dividerSeq[d]!, kind: 'divider', b, d, rows: rowCount(dividerLines(divider.label)) }))
  })
  // A note sits before the event whose number equals the events it has seen.
  for (const note of diagram.notes) add(note.afterIndex + 1, { seq: note.eventCount - 0.5, kind: 'note', note })
  for (const items of gaps.values()) items.sort((x, y) => x.seq - y.seq)
  return gaps
}

function computeRows(
  diagram: SequenceDiagram,
  actorIdx: Map<string, number>,
  lifelineX: number[],
  boxHeights: number[],
  heights: { head: number; footer: number },
  headY: number,
): Rows {
  const { blocks } = diagram
  const rows: BlockRows = {
    topY: [], bottomY: [], dividerY: blocks.map(block => new Array(block.dividers.length).fill(undefined)),
  }
  const labelY: number[] = []
  const arrowY: number[] = []
  const notes: NoteBox[] = []
  let y = headY + heights.head + headY // right below the header boxes and the lower frame line

  const items = itemsByGap(diagram)
  const lifecycle = new Map<number, Partial<ActorSpan>>()
  for (let m = 0; m <= diagram.messages.length; m++) {
    for (const item of items.get(m) ?? []) {
      y = placeItem(item, y, rows, notes, actorIdx, lifelineX)
    }
    if (m < diagram.messages.length) {
      y = placeMessage(diagram.messages[m]!, m, y, labelY, arrowY)
      y = placeLifecycle(diagram, m, y, arrowY[m]!, boxHeights, lifecycle)
    }
  }

  const footerY = y + 1 // gap before footer
  const actorSpans = diagram.actors.map((_, i) => actorSpan(lifecycle.get(i) ?? {}, headY, heights.head, footerY))
  return { actorSpans, labelY, arrowY, notes, rows, footerY, height: footerY + heights.footer }
}

/** Box and lifeline of actor `i` from what `create` and `destroy` fixed, the rest from the header and footer. */
function actorSpan(fixed: Partial<ActorSpan>, headY: number, boxHeight: number, footerY: number): ActorSpan {
  return {
    boxY: fixed.boxY ?? headY,
    boxBottomY: fixed.boxBottomY ?? headY + boxHeight - 1,
    lifelineEndY: fixed.destroyY === undefined ? footerY : fixed.destroyY - 1,
    ...(fixed.destroyY !== undefined && { destroyY: fixed.destroyY }),
  }
}

/**
 * Rows that the actors created or destroyed by message m need: the box of a
 * created actor stands beside the arrow (one row above it, so a taller box
 * pushes the next message down), the cross of a destroyed one in the row after
 * the message, which takes that row. Records the rows in `lifecycle` by actor index, returns the next free row.
 */
function placeLifecycle(
  diagram: SequenceDiagram, m: number, y: number, arrowY: number, boxHeights: number[], lifecycle: Map<number, Partial<ActorSpan>>,
): number {
  diagram.actors.forEach((actor, i) => {
    if (actor.createdAt === m) {
      const boxY = arrowY - 1
      const boxBottomY = boxY + boxHeights[i]! - 1
      lifecycle.set(i, { ...lifecycle.get(i), boxY, boxBottomY })
      y = Math.max(y, boxBottomY)
    }
  })
  const destroyed = diagram.actors.flatMap((actor, i) => (actor.destroyedAt === m ? [i] : []))
  for (const i of destroyed) lifecycle.set(i, { ...lifecycle.get(i), destroyY: y })
  return destroyed.length > 0 ? y + 1 : y
}

/** Rows of one message at y. Returns the next free row. */
function placeMessage(msg: SequenceDiagram['messages'][number], m: number, y: number, labelY: number[], arrowY: number[]): number {
  y += 1 // blank row before message
  const msgLines = lineCount(msg.label)
  if (msg.from === msg.to) {
    // Self-message occupies 3+ rows: top-arm, label-col(s), bottom-arm
    labelY[m] = y + 1
    arrowY[m] = y
    return y + 2 + msgLines
  }
  // Normal message: label row(s) then arrow row
  labelY[m] = y
  arrowY[m] = y + msgLines
  return y + msgLines + 1
}

/** Rows of a block opening, divider, block end or note. Returns the next free row. */
function placeItem(
  item: GapItem,
  y: number,
  rows: BlockRows,
  notes: NoteBox[],
  actorIdx: Map<string, number>,
  lifelineX: number[],
): number {
  switch (item.kind) {
    case 'open':
      rows.topY[item.b] = y + 1 // after 1 blank row; the title takes item.rows rows
      return y + 1 + item.rows
    case 'divider':
      rows.dividerY[item.b]![item.d] = y + 1
      return y + 1 + item.rows
    case 'close':
      rows.bottomY[item.b] = y + 1
      return y + 2
    case 'note': {
      const box = noteBox(item.note, actorIdx, lifelineX)
      notes.push({ ...box, y: y + 1 })
      return y + 1 + box.height
    }
  }
}

// ---- Width ----

/** Columns from the last character of a self-message label to the canvas edge. */
const SELF_RIGHT_MARGIN = 4

/** Canvas width: lifelines and footer boxes, self-message labels, notes, blocks. */
function computeWidth(
  diagram: SequenceDiagram,
  actorIdx: Map<string, number>,
  lifelineX: number[],
  halfBox: number[],
  notes: NoteBox[],
  extent: BlockExtent,
  frames: BoxFrame[],
): number {
  const lastLL = lifelineX[lifelineX.length - 1] ?? 0
  const lastHalf = halfBox[halfBox.length - 1] ?? 0
  let width = lastLL + lastHalf + 2
  for (const msg of diagram.messages) {
    if (msg.from === msg.to) {
      const textEnd = lifelineX[actorIdx.get(msg.from)!]! + selfTextReach(msg.label)
      width = Math.max(width, textEnd + SELF_RIGHT_MARGIN)
    }
  }
  for (const note of notes) width = Math.max(width, note.x + note.width + 1)
  for (const frame of frames) width = Math.max(width, frame.right + 1)
  for (const right of extent.right) width = Math.max(width, right + 1)
  return width
}
