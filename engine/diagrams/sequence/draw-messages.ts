// ============================================================================
// Sequence diagram messages
//
// Draws the arrows between lifelines and their labels: normal messages
// (label above the arrow) and self-messages (a loop to the right).
// ============================================================================

import { splitLines, maxLineWidth } from '../../core/multiline-draw.js'
import type { ArrowHead, Message } from './types.js'
import { SELF_LOOP_W } from './block-layout.js'
import { arrowHead } from './charset.js'
import { actorBoxBounds } from './actor-box.js'
import { putText, type DrawContext } from './draw-context.js'

export function drawMessage(ctx: DrawContext, m: number): void {
  const msg = ctx.diagram.messages[m]!
  if (msg.from === msg.to) drawSelfMessage(ctx, m, msg)
  else drawNormalMessage(ctx, m, msg)
}

function lineChar(ctx: DrawContext, msg: Message): string {
  return msg.lineStyle === 'dashed' ? ctx.charset.dashedMessage : ctx.charset.h
}

/**
 * Self-message: loop to the right of the lifeline, one row per label line
 *   ├──┐           (row 0 = arrow row)
 *   │  │ Label     (rows 1..n, one per label line)
 *   │◀─┘           (row n + 1, the head sits next to the lifeline)
 * Without a head the last row starts with a branch (├──┘); with `<<->>` the
 * first row starts with a head as well (│◀─┐).
 */
function drawSelfMessage(ctx: DrawContext, m: number, msg: Message): void {
  const { layout, charset: cs, canvas } = ctx
  const x = layout.lifelineX[layout.actorIdx.get(msg.from)!]!
  const y0 = layout.arrowY[m]!
  const cornerX = x + SELF_LOOP_W
  const labelLines = splitLines(msg.label)

  drawLoopRow(ctx, msg, x, y0, cornerX, cs.loopTop, msg.bothEnds ? 'filled' : 'none')
  labelLines.forEach((text, i) => {
    canvas.set(cornerX, y0 + 1 + i, cs.v, 'line')
    putText(ctx, cornerX + 2, y0 + 1 + i, text, 'text', layout.width)
  })
  drawLoopRow(ctx, msg, x, y0 + 1 + labelLines.length, cornerX, cs.loopBottom, msg.arrowHead)
}

/** One horizontal row of a self-message loop: branch or head at the lifeline, line, corner. */
function drawLoopRow(
  ctx: DrawContext, msg: Message, x: number, y: number, cornerX: number, corner: string, head: ArrowHead,
): void {
  const { charset: cs, canvas } = ctx
  const hasHead = head !== 'none'
  if (hasHead) canvas.set(x + 1, y, arrowHead(cs, 'left', head), 'arrow')
  else canvas.set(x, y, cs.jl, 'junction')
  for (let i = x + (hasHead ? 2 : 1); i < cornerX; i++) canvas.set(i, y, lineChar(ctx, msg), 'line')
  canvas.set(cornerX, y, corner, 'corner')
}

/** Normal message: label on the rows above, arrow on the row below. */
function drawNormalMessage(ctx: DrawContext, m: number, msg: Message): void {
  const { layout } = ctx
  const fi = layout.actorIdx.get(msg.from)!
  const ti = layout.actorIdx.get(msg.to)!
  const arrowY = layout.arrowY[m]!
  const fromX = layout.lifelineX[fi]!
  const toX = arrowEndX(ctx, m, fi, ti)
  // The label is centered between the lifelines, the last one standing where the arrow ends.
  const columns = layout.lifelineX.map((x, i) => (i === ti ? toX : x))

  drawLabel(ctx, msg, layout.labelY[m]!, labelCenter(columns, msg, fi, ti))
  drawArrowLine(ctx, msg, arrowY, fromX, toX)
}

/** Column where the arrow ends: the lifeline of the receiver, or the border of its box if the message creates it. */
function arrowEndX(ctx: DrawContext, m: number, fi: number, ti: number): number {
  const { layout, diagram } = ctx
  const lifelineX = layout.lifelineX[ti]!
  const target = diagram.actors[ti]!
  if (target.createdAt !== m) return lifelineX
  const { left, right } = actorBoxBounds(target.label, lifelineX)
  return layout.lifelineX[fi]! < lifelineX ? left : right
}

/**
 * Arrow row: a branch (or, for `<<->>`, a head) on the start lifeline, the
 * line (crossing marks on lifelines in between) and the head one column before
 * the target lifeline, which runs through unbroken. Without a head the line
 * ends in a branch on the target lifeline.
 *   ├───────┼──────▶│
 */
function drawArrowLine(ctx: DrawContext, msg: Message, y: number, fromX: number, toX: number): void {
  const { canvas, charset: cs } = ctx
  const dir = fromX < toX ? 1 : -1
  const head = msg.arrowHead
  const tailX = msg.bothEnds ? fromX + dir : fromX
  const endX = head === 'none' ? toX : toX - dir
  const lifelines = new Set(ctx.layout.lifelineX.filter((_, i) => isAlive(ctx, i, y)))
  const line = lineChar(ctx, msg)

  if (msg.bothEnds) canvas.set(tailX, y, arrowHead(cs, dir === 1 ? 'left' : 'right', 'filled'), 'arrow')
  else if (lifelines.has(fromX)) canvas.set(fromX, y, dir === 1 ? cs.jl : cs.jr, 'junction')
  for (let x = Math.min(tailX, endX) + 1; x < Math.max(tailX, endX); x++) {
    if (lifelines.has(x)) canvas.set(x, y, cs.cross, 'junction')
    else canvas.set(x, y, line, 'line')
  }
  if (head === 'none') {
    if (lifelines.has(toX)) canvas.set(toX, y, dir === 1 ? cs.jr : cs.jl, 'junction')
  }
  else canvas.set(endX, y, arrowHead(cs, dir === 1 ? 'right' : 'left', head), 'arrow')
}

/** Does actor i have a lifeline in row y? Before its creation and after its destruction there is none. */
function isAlive(ctx: DrawContext, i: number, y: number): boolean {
  const span = ctx.layout.actorSpans[i]!
  return span.boxBottomY < y && y <= span.lifelineEndY
}

/**
 * Column the label is centered on. If lifelines lie in between, it is the
 * free gap nearest to the middle, so the label does not cover a lifeline.
 * `llX` holds the columns of the lifelines, where the arrow ends for the receiver.
 */
function labelCenter(llX: number[], msg: Message, fi: number, ti: number): number {
  const mid = Math.floor((llX[fi]! + llX[ti]!) / 2)
  const lo = Math.min(fi, ti)
  const hi = Math.max(fi, ti)
  if (hi - lo <= 1) return mid
  const labelW = maxLineWidth(msg.label)
  let best: number | undefined
  for (let g = lo; g < hi; g++) {
    const free = llX[g + 1]! - llX[g]! - 1
    if (labelW > free - 2) continue
    const center = Math.floor((llX[g]! + llX[g + 1]!) / 2)
    if (best === undefined || Math.abs(center - mid) < Math.abs(best - mid)) best = center
  }
  return best ?? mid
}

/** Label lines, each centered on `center`, starting at row `y`. */
function drawLabel(ctx: DrawContext, msg: Message, y: number, center: number): void {
  splitLines(msg.label).forEach((line, i) => {
    const start = center - Math.floor(line.length / 2)
    for (let k = 0; k < line.length; k++) {
      if (start + k >= 0) putText(ctx, start + k, y + i, line[k]!, 'text', ctx.layout.width)
    }
  })
}
