// ============================================================================
// Sequence diagram drawing
//
// Draws a laid-out sequence diagram onto a canvas. The order matters, later
// characters overwrite earlier ones: lifelines, actor boxes over them,
// messages, blocks, notes.
// ============================================================================

import { splitLines, maxLineWidth } from '../../core/multiline-draw.js'
import { LineCanvas } from '../../core/line-canvas.js'
import type { Picture } from '../../core/picture.js'
import type { SequenceDiagram } from './types.js'
import type { SequenceLayout, NoteBox } from './layout.js'
import { BOX_PAD, actorBoxBounds, actorBoxHeight } from './actor-box.js'
import type { Charset } from './charset.js'
import { putText, drawFrame, type DrawContext } from './draw-context.js'
import { drawMessage } from './draw-messages.js'
import { drawBlocks } from './draw-blocks.js'
import { drawBoxFrames } from './draw-boxes.js'

export function drawSequence(diagram: SequenceDiagram, layout: SequenceLayout, charset: Charset): Picture {
  const canvas = new LineCanvas(layout.width + 1, layout.height)
  const ctx: DrawContext = { diagram, layout, charset, canvas }
  drawLifelines(ctx)
  drawActorBoxes(ctx)
  drawBoxFrames(ctx)
  diagram.messages.forEach((_, m) => drawMessage(ctx, m))
  drawBlocks(ctx)
  layout.notes.forEach(note => drawNote(ctx, note))
  return canvas.toPicture()
}

function drawLifelines(ctx: DrawContext): void {
  const { layout, charset, canvas } = ctx
  layout.lifelineX.forEach((x, i) => {
    const span = layout.actorSpans[i]!
    for (let y = span.boxBottomY + 1; y <= span.lifelineEndY; y++) canvas.set(x, y, charset.v, 'line')
    if (span.destroyY !== undefined) canvas.set(x, span.destroyY, charset.destroyMark, 'arrow')
  })
}

/** Header and footer boxes, drawn over the lifelines. A created actor has its box at its message, a destroyed one no footer box. */
function drawActorBoxes(ctx: DrawContext): void {
  const { diagram, layout, charset, canvas } = ctx
  diagram.actors.forEach((actor, i) => {
    const x = layout.lifelineX[i]!
    const span = layout.actorSpans[i]!
    drawActorBox(ctx, x, span.boxY, actor.label)
    // Lifeline junctions on box borders (Unicode only)
    if (!charset.ascii) canvas.set(x, span.boxBottomY, charset.jt, 'junction')
    if (span.destroyY !== undefined) return
    drawActorBox(ctx, x, layout.footerY, actor.label)
    if (!charset.ascii) canvas.set(x, layout.footerY, charset.jb, 'junction')
  })
}

/** A bordered box centered on column cx, label lines centered inside. */
function drawActorBox(ctx: DrawContext, cx: number, topY: number, label: string): void {
  const lines = splitLines(label)
  const maxW = maxLineWidth(label)
  const { left, right } = actorBoxBounds(label, cx)
  drawFrame(ctx, left, topY, right, topY + actorBoxHeight(label) - 1, 'border')
  lines.forEach((line, i) => {
    const textX = left + 1 + BOX_PAD + Math.floor((maxW - line.length) / 2)
    putText(ctx, textX, topY + 1 + i, line, 'text')
  })
}

function drawNote(ctx: DrawContext, note: NoteBox): void {
  // Ensure canvas is big enough
  ctx.canvas.grow(note.x + note.width, note.y + note.height)
  // Lifelines do not run through the box.
  for (let y = note.y + 1; y < note.y + note.height - 1; y++) {
    for (let x = note.x + 1; x < note.x + note.width - 1; x++) ctx.canvas.set(x, y, ' ', 'text')
  }
  drawFrame(ctx, note.x, note.y, note.x + note.width - 1, note.y + note.height - 1, 'border')
  // Every line is centered in the box, like Mermaid does.
  const inner = note.width - 2
  note.lines.forEach((line, i) => putText(ctx, note.x + 1 + Math.floor((inner - line.length) / 2), note.y + 1 + i, line, 'text'))
}
