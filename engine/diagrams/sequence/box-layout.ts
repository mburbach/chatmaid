// ============================================================================
// Sequence diagram box layout
//
// A `box` is drawn as a frame around the header boxes of its members. This
// works out the room the frames need between lifelines and where they stand.
// ============================================================================

import type { SequenceDiagram } from './types.js'
import { spreadOverGaps } from './gap-spread.js'

/** Columns a frame needs besides its title: two corners and at least one rule. */
const FRAME_OVERHEAD = 3
/** Columns from a header box to the frame around it. */
const FRAME_BORDER = 1
/** Empty columns between two frames. */
const FRAME_GAP = 2
/** Empty columns between a frame and a header box that is not inside it. */
const HEAD_GAP = 1

/** A box seen from the lifelines: the first and last member and the room the title needs. */
export interface BoxSpan {
  title: string
  /** Index of the first and last lifeline inside the frame. */
  first: number
  last: number
  /** Columns the frame reaches beyond the outer header boxes on each side, border included. */
  extra: number
}

/** Position of a frame on the canvas. */
export interface BoxFrame {
  title: string
  left: number
  right: number
  /** Lifelines inside the frame. */
  first: number
  last: number
}

const leftReach = (width: number) => Math.floor(width / 2)
const rightReach = (width: number) => width - 1 - Math.floor(width / 2)

export function boxSpans(diagram: SequenceDiagram, actorIdx: Map<string, number>, headWidths: number[]): BoxSpan[] {
  return diagram.boxes.map(box => {
    const members = box.actorIds.map(id => actorIdx.get(id)!)
    const first = Math.min(...members)
    const last = Math.max(...members)
    const missing = box.title.length + FRAME_OVERHEAD - headWidths[first]! - 2 * FRAME_BORDER
    // One member cannot spread the title over lifelines, so the frame grows around its header.
    const growth = first === last ? Math.ceil(Math.max(0, missing) / 2) : 0
    return { title: box.title, first, last, extra: FRAME_BORDER + growth }
  })
}

/** Minimum distance between neighbouring lifelines so the frames fit and keep their distance. */
function frameClearances(spans: BoxSpan[], headWidths: number[]): number[] {
  const gaps: number[] = new Array(Math.max(headWidths.length - 1, 0)).fill(0)
  for (let i = 0; i < gaps.length; i++) {
    const frameRight = spans.find(s => s.last === i)
    const frameLeft = spans.find(s => s.first === i + 1)
    if (!frameRight && !frameLeft) continue
    const reach = rightReach(headWidths[i]!) + (frameRight?.extra ?? 0) + leftReach(headWidths[i + 1]!) + (frameLeft?.extra ?? 0)
    gaps[i] = reach + (frameRight && frameLeft ? FRAME_GAP : HEAD_GAP) + 1
  }
  return gaps
}

/** Minimum distance between neighbouring lifelines for all frames: the titles and the clearances. */
export function boxGaps(spans: BoxSpan[], headWidths: number[]): number[] {
  const gaps = frameClearances(spans, headWidths)
  for (const span of spans) {
    if (span.first === span.last) continue
    const reach = leftReach(headWidths[span.first]!) + rightReach(headWidths[span.last]!) + 2 * span.extra
    const titleRoom = span.title.length + FRAME_OVERHEAD - 1 - reach
    spreadOverGaps(gaps, span.first, span.last, titleRoom)
  }
  return gaps
}

/** Smallest x of the first lifeline so a frame around it starts at column 0 at the earliest. */
export function boxEdgeMargin(spans: BoxSpan[], headWidths: number[]): number {
  const margins = spans.flatMap(s => (s.first === 0 ? [leftReach(headWidths[0]!) + s.extra] : []))
  return Math.max(0, ...margins)
}

/** Frames hugging the header boxes of their members. */
export function boxFrames(spans: BoxSpan[], lifelineX: number[], headWidths: number[]): BoxFrame[] {
  return spans.map(span => ({
    title: span.title,
    first: span.first,
    last: span.last,
    left: lifelineX[span.first]! - leftReach(headWidths[span.first]!) - span.extra,
    right: lifelineX[span.last]! + rightReach(headWidths[span.last]!) + span.extra,
  }))
}
