// ============================================================================
// Sequence diagram block layout
//
// Everything about blocks (loop/alt/opt/par/...) that does not depend on the
// vertical position: how they nest, which color slot each gets, and how far
// each one reaches to the left and right.
// ============================================================================

import type { Block, SequenceDiagram } from './types.js'
import { splitLines, maxLineWidth } from '../../core/multiline-draw.js'
import { noteReach, noteSpan } from './note-layout.js'
import { actorBoxWidth } from './actor-box.js'

/** Self-message loop: arm width and gap before the label. */
export const SELF_LOOP_W = 4
export const SELF_LABEL_GAP = 2

/** How the blocks of a diagram nest. All arrays are indexed by block. */
export interface BlockNesting {
  /** Number of blocks around each block. */
  depth: number[]
  /** Levels of blocks inside each block, 0 for a block without inner blocks. */
  inner: number[]
  /** Color slot of each block, drawn with the role `block-<slot>`. */
  slot: number[]
  /** Is block `inner` completely inside block `outer`? */
  encloses: (outer: number, inner: number) => boolean
  /** Columns each frame must reach left of its first lifeline so continuation lines of titles and dividers clear it. */
  continuation: number[]
}

/**
 * Display lines of a label in brackets: `[` before the first line, `]` after
 * the last one, further lines indented by one column.
 */
function bracketed(prefix: string, label: string): string[] {
  const parts = splitLines(label)
  const last = parts.length - 1
  return parts.map((part, i) => {
    return (i === 0 ? `${prefix}[` : ' ') + part + (i === last ? ']' : '')
  })
}

/** Lines of a block title: `alt [t` and ` u]` for `alt t<br/>u`. */
export function blockTitleLines(block: Block): string[] {
  return block.label ? bracketed(block.type + ' ', block.label) : [block.type]
}

/** Lines of a divider label, none for a divider without one. */
export function dividerLines(label: string): string[] {
  return label ? bracketed('', label) : []
}

/** Blank columns between a continuation line and the lifeline right of it. */
const CONTINUATION_GAP = 2

/** Display lines of the title and all dividers of a block. */
function labelLines(block: Block): string[] {
  return [blockTitleLines(block), ...block.dividers.map(d => dividerLines(d.label))].flat()
}

/** Rows a title or divider takes, at least one. */
export function rowCount(lines: string[]): number {
  return Math.max(1, lines.length)
}

/**
 * Reach of each block left of its first lifeline for its continuation lines
 * (rows below the first). Outer blocks stay 2 columns outside inner ones.
 */
function continuationReach(blocks: Block[], nesting: Pick<BlockNesting, 'inner' | 'encloses'>): number[] {
  const reach: number[] = []
  const innerFirst = blocks.map((_, b) => b).sort((x, y) => nesting.inner[x]! - nesting.inner[y]!)
  for (const b of innerFirst) {
    const continuations = [blockTitleLines(blocks[b]!), ...blocks[b]!.dividers.map(d => dividerLines(d.label))].flatMap(l => l.slice(1))
    const own = continuations.length === 0 ? 0 : maxLineWidth(continuations.join('\n')) + 1 + CONTINUATION_GAP
    const inside = blocks.map((_, i) => i).filter(i => nesting.encloses(b, i)).map(i => reach[i]! + 2)
    reach[b] = Math.max(own, ...inside)
  }
  return reach
}

/** Columns from a block frame to the nearest lifeline it encloses: the frame, then 5 spaces. */
export const BLOCK_PADDING = 6

/** Columns from the lifeline to the last character of a self-message label. */
export function selfTextReach(label: string): number {
  return SELF_LOOP_W + SELF_LABEL_GAP + maxLineWidth(label) - 1
}

/** Distance between a block border and the outermost lifeline in it. */
export function blockMargin(nesting: BlockNesting, b: number): number {
  return BLOCK_PADDING + 2 * nesting.inner[b]!
}

/** Number of blocks around message m. */
export function messageDepth(blocks: Block[], m: number): number {
  return blocks.filter(b => b.startIndex <= m && m <= b.endIndex).length
}

export function computeNesting(blocks: Block[]): BlockNesting {
  // Source positions of opening and end tell exactly which blocks are inside which, empty blocks too.
  const encloses = (outer: number, inner: number) =>
    blocks[outer]!.openSeq < blocks[inner]!.openSeq && blocks[inner]!.endSeq < blocks[outer]!.endSeq
  const depth = blocks.map((_, b) => blocks.filter((_, o) => encloses(o, b)).length)
  const inner: number[] = []
  for (let b = 0; b < blocks.length; b++) {
    inner[b] = Math.max(0, ...blocks.map((_, i) => (encloses(b, i) ? inner[i]! + 1 : 0)))
  }
  const nesting = { depth, inner, slot: [] as number[], encloses, continuation: [] as number[] }
  nesting.slot = assignSlots(blocks, nesting)
  nesting.continuation = continuationReach(blocks, nesting)
  return nesting
}

/**
 * Color slot of each block: the lowest slot that no block around it uses and
 * that differs from the block just before it on the same level.
 */
function assignSlots(blocks: Block[], nesting: Pick<BlockNesting, 'depth' | 'encloses'>): number[] {
  const { depth, encloses } = nesting
  const slot: number[] = []
  const order = blocks.map((_, b) => b).sort((x, y) =>
    blocks[x]!.openSeq - blocks[y]!.openSeq)
  const outerOf = (b: number) => blocks.map((_, o) => o).filter(o => encloses(o, b))
  for (const b of order) {
    const outer = outerOf(b)
    const used = new Set(outer.map(o => slot[o]!))
    const sameLevel = (o: number) =>
      o !== b && slot[o] !== undefined && blocks[o]!.endSeq < blocks[b]!.openSeq &&
      outerOf(o).length === outer.length && outer.every(x => encloses(x, o))
    const before = order.filter(sameLevel).sort((x, y) => blocks[y]!.endSeq - blocks[x]!.endSeq)[0]
    if (before !== undefined) used.add(slot[before]!)
    let free = 0
    while (used.has(free)) free++
    slot[b] = free
  }
  return slot
}

/** Horizontal extent of the blocks, indexed by block. */
export interface BlockExtent {
  left: number[]
  right: number[]
}

/**
 * Horizontal extent of each block: its margin around the lifelines it
 * touches, and wide enough for self-message labels, its title and the labels
 * of its dividers. Outer blocks reach past the inner ones.
 */
export function computeExtent(
  diagram: SequenceDiagram,
  spans: BlockSpan[],
  llX: number[],
  nesting: BlockNesting,
): BlockExtent {
  const extent = lifelineExtent(spans, llX, nesting)
  widenForTitles(diagram.blocks, nesting, extent)
  return extent
}

/** Lifelines a block touches, as actor indexes. */
export interface BlockSpan {
  first: number
  last: number
  /** Columns from the last lifeline to the end of a self-message text there, 0 without one. */
  lastTextReach: number
  /** Columns a note in the block reaches left of the first lifeline, right of the last one. */
  leftNoteReach: number
  rightNoteReach: number
  /** Does the block hold no message and no note? */
  empty: boolean
}

/** Columns from a block frame to a note box inside: the frame, then one space. */
const NOTE_FRAME_GAP = 2

/** Columns from the first lifeline of a block to its left border. */
export function blockLeftReach(nesting: BlockNesting, b: number, span: BlockSpan): number {
  return Math.max(blockMargin(nesting, b), noteFrameReach(nesting, b, span.leftNoteReach), nesting.continuation[b]!)
}

/** Frame distance for a note reaching `reach` columns out. Outer frames stay clear of inner ones. */
function noteFrameReach(nesting: BlockNesting, b: number, reach: number): number {
  return reach > 0 ? reach + NOTE_FRAME_GAP + 2 * nesting.inner[b]! : 0
}

/** Lifelines touched by the messages of a block (actor 0 for a block without messages). */
export function blockSpan(diagram: SequenceDiagram, actorIdx: Map<string, number>, block: Block): BlockSpan {
  let first = Infinity
  let last = 0
  const textReach = new Map<number, number>()
  for (let m = block.startIndex; m <= block.endIndex && m < diagram.messages.length; m++) {
    const msg = diagram.messages[m]!
    const f = actorIdx.get(msg.from) ?? 0
    const t = actorIdx.get(msg.to) ?? 0
    first = Math.min(first, f, t)
    last = Math.max(last, f, t)
    if (f === t) {
      const reach = selfTextReach(msg.label)
      textReach.set(f, Math.max(textReach.get(f) ?? 0, reach))
    }
  }
  const placed = [
    ...diagram.notes
      .filter(n => block.openSeq < n.eventCount && n.eventCount <= block.endSeq)
      .map(note => ({ span: noteSpan(note, actorIdx), reach: noteReach(note, actorIdx) })),
    ...createdBoxReaches(diagram, actorIdx, block),
  ]
  for (const { span } of placed) {
    first = Math.min(first, span.first)
    last = Math.max(last, span.last)
  }
  const empty = first === Infinity
  if (empty) first = 0
  // Notes at the outer lifelines of the block decide how far its frame reaches out.
  const leftReaches = placed.filter(p => p.span.first === first).map(p => p.reach.left)
  const rightReaches = placed.filter(p => p.span.last === last).map(p => p.reach.right)
  return {
    first, last, empty, lastTextReach: textReach.get(last) ?? 0,
    leftNoteReach: Math.max(0, ...leftReaches), rightNoteReach: Math.max(0, ...rightReaches),
  }
}

/**
 * Boxes of actors created inside the block stick out of their lifeline like
 * a note does, and the frame must stay clear of them.
 */
function createdBoxReaches(diagram: SequenceDiagram, actorIdx: Map<string, number>, block: Block) {
  const inBlock = diagram.actors.filter(actor => actor.createdAt !== undefined && actor.createdAt >= block.startIndex && actor.createdAt <= block.endIndex)
  return inBlock.map(actor => {
    const width = actorBoxWidth(actor.label)
    const i = actorIdx.get(actor.id)!
    return { span: { first: i, last: i }, reach: { left: Math.floor(width / 2), right: Math.ceil(width / 2) - 1 } }
  })
}

/** Columns from the last lifeline of a block to its right border. */
function rightReach(span: BlockSpan, margin: number, nesting: BlockNesting, b: number): number {
  return Math.max(span.lastTextReach + margin, noteFrameReach(nesting, b, span.rightNoteReach))
}

/**
 * Margin around the lifelines a block touches, plus room for self-message
 * labels. Blocks that reach past the lifelines given so far (llX is still
 * being built) get an empty extent.
 */
function lifelineExtent(spans: BlockSpan[], llX: number[], nesting: BlockNesting): BlockExtent {
  const left: number[] = []
  const right: number[] = []
  spans.forEach((span, b) => {
    if (span.last >= llX.length) {
      left[b] = right[b] = 0
      return
    }
    const margin = blockMargin(nesting, b)
    left[b] = Math.max(0, llX[span.first]! - blockLeftReach(nesting, b, span))
    right[b] = llX[span.last]! + rightReach(span, margin, nesting, b)
  })
  return { left, right }
}

/**
 * Blocks are wide enough for their title and divider labels, and outer
 * blocks reach past the inner ones. Before, a long title was cut off at the
 * right frame. Inner blocks come first.
 */
function widenForTitles(blocks: Block[], nesting: BlockNesting, extent: BlockExtent): void {
  const byInner = blocks.map((_, b) => b).sort((x, y) => nesting.inner[x]! - nesting.inner[y]!)
  for (const b of byInner) {
    const block = blocks[b]!
    const textW = maxLineWidth(labelLines(block).join('\n'))
    extent.right[b] = Math.max(extent.right[b]!, extent.left[b]! + textW + 2)
    for (let i = 0; i < blocks.length; i++) {
      if (nesting.encloses(b, i)) extent.right[b] = Math.max(extent.right[b]!, extent.right[i]! + 2)
    }
  }
}

/**
 * An empty block has no lifelines of its own. Inside another block it takes
 * that block's lifelines, so its frame sits inside. At the top it takes the
 * lifelines of the next message, else of the one before, else the first
 * lifeline.
 */
export function inheritEmptySpans(
  diagram: SequenceDiagram,
  actorIdx: Map<string, number>,
  spans: BlockSpan[],
  nesting: BlockNesting,
): BlockSpan[] {
  const result = [...spans]
  // Outer blocks first, so a block around an empty block has its lifelines already.
  const outerFirst = spans.map((_, b) => b).sort((x, y) => nesting.depth[x]! - nesting.depth[y]!)
  for (const b of outerFirst) {
    if (!spans[b]!.empty) continue
    const parent = spans.findIndex((_, o) => nesting.encloses(o, b) && nesting.depth[o] === nesting.depth[b]! - 1)
    const lifelines = parent >= 0 ? result[parent]! : neighborMessageSpan(diagram, actorIdx, diagram.blocks[b]!)
    result[b] = { ...result[b]!, first: lifelines.first, last: lifelines.last }
  }
  return result
}

/** Lifelines of the message after a block, else before it, else the first lifeline. */
function neighborMessageSpan(diagram: SequenceDiagram, actorIdx: Map<string, number>, block: Block): { first: number; last: number } {
  const msg = diagram.messages[block.startIndex] ?? diagram.messages[block.startIndex - 1]
  if (!msg) return { first: 0, last: 0 }
  const ends = [msg.from, msg.to].map(id => actorIdx.get(id) ?? 0)
  return { first: Math.min(...ends), last: Math.max(...ends) }
}
