// ============================================================================
// ASCII renderer — room for the notes beside composite states
//
// A note beside a composite state stands outside the frame, centred on its
// height (see draw-notes.ts). Its column is asked for like any note column.
// The height is a matter for this file: if the stack is taller than the frame
// turns out to be, the frame grows, half of the missing rows at the top and
// half at the bottom, on the padding rows inside it. If a straight edge runs
// past the note (see note-edge-row.ts), the stack stands above that edge and
// the frame grows at the top until the stack fits there.
// ============================================================================

import type { AsciiGraph, NoteStack } from './graph-types.js'
import type { SizeRequests } from './grid-size-requests.js'
import { isFrameAnchor } from './note-anchor.js'
import { offsetInLine } from './grid-coords.js'
import { stackHeight } from './note-layout.js'

/** Characters the rows y0..y1 of a frame have with the requests so far. */
function frameHeight(requests: SizeRequests, y0: number, y1: number): number {
  let sum = 0
  for (let y = y0; y <= y1; y++) sum += requests.height(y)
  return sum
}

/** Rows the stack lacks above its straight edge, which runs in the row `edgeRow` of the frame. */
function missingAboveEdge(graph: AsciiGraph, requests: SizeRequests, stack: NoteStack, y0: number, edgeRow: number): number {
  const edgeOffset = offsetInLine(requests.height(edgeRow), graph.fineLines.rows.kindOf(edgeRow))
  return stackHeight(stack) - frameHeight(requests, y0 + 1, edgeRow - 1) - edgeOffset
}

/** Let the frame grow at the top until the stack fits above the straight edge. */
function requestRoomAboveEdge(graph: AsciiGraph, requests: SizeRequests, stack: NoteStack, y0: number): void {
  if (stack.edgeRow === undefined) return
  const missing = missingAboveEdge(graph, requests, stack, y0, stack.edgeRow)
  if (missing > 0) requests.request('y', y0 + 1, requests.height(y0 + 1) + missing, 'note')
}

/** Make a frame as tall as the tallest stack beside it. Run once the heights of the other rows are asked for. */
export function requestFrameNoteRoom(graph: AsciiGraph, requests: SizeRequests): void {
  for (const stack of graph.noteStacks) {
    if (!isFrameAnchor(stack.anchor)) continue
    const rect = graph.frames.rectOf(stack.anchor)!
    requestRoomAboveEdge(graph, requests, stack, rect.y0)
    const missing = stackHeight(stack) - frameHeight(requests, rect.y0, rect.y1)
    if (missing <= 0) continue
    const top = Math.floor(missing / 2)
    requests.request('y', rect.y0 + 1, requests.height(rect.y0 + 1) + top, 'note')
    requests.request('y', rect.y1 - 1, requests.height(rect.y1 - 1) + missing - top, 'note')
  }
}
