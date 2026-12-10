import type { ArrowHead, SequenceDiagram, Message, Block } from './types.js'
import { normalizeBrTags } from '../../core/multiline-draw.js'
import { CSS_COLOR_NAMES } from './css-colors.js'
import { runHandlers, type LineHandler } from '../../core/line-handlers.js'

// ============================================================================
// Sequence diagram parser
//
// Parses Mermaid sequenceDiagram syntax into a SequenceDiagram structure.
//
// Supported syntax:
//   participant A as Alice
//   actor B as Bob
//   A->>B: Solid arrow
//   A-->>B: Dashed arrow
//   A-)B: Open arrow
//   A--)B: Dashed open arrow
//   A-xB: Line ending in a cross
//   A--xB: Dashed line ending in a cross
//   A->>+B: Activate target
//   A-->>-B: Deactivate source
//   loop Label ... end
//   alt Label ... else Label ... end
//   opt Label ... end
//   par Label ... and Label ... end
//   Note left of A: Text
//   Note right of A: Text
//   Note over A,B: Text
//   create participant C / create actor C: the next message to C creates it
//   destroy C: the lifeline of C ends with the next message from or to C
//   box [Colour] [Title] ... end (groups the participants declared inside)
// ============================================================================

/** A block that has been opened but not yet closed by "end". */
interface OpenBlock {
  kind: 'block'
  type: Block['type']
  label: string
  startIndex: number
  dividers: Block['dividers']
  openSeq: number
  dividerSeq: number[]
}

/** A `box` that has been opened but not yet closed by "end". */
interface OpenBox {
  kind: 'box'
  title: string
  /** Actors declared inside the box. */
  actorIds: string[]
  /** A box inside another box is ignored, but its `end` still closes it. */
  ignored: boolean
}

/** Mutable state that the line handlers share while one diagram is parsed. */
interface SequenceParseContext {
  diagram: SequenceDiagram
  /** Track actor IDs to auto-create actors referenced in messages */
  actorIds: Set<string>
  /** Open blocks and boxes, innermost last. Every `end` closes the last one. */
  openStack: Array<OpenBlock | OpenBox>
  /** Block events (opening, divider, end) seen so far, so notes know where they sit among them. */
  eventCount: number
  /** Actor announced by `create` that waits for its message. */
  pendingCreate?: string
  /** Actor announced by `destroy` that waits for its message. */
  pendingDestroy?: string
}

/**
 * Parse a Mermaid sequence diagram.
 * Expects the first line to be "sequenceDiagram".
 */
export function parseSequenceDiagram(lines: string[]): SequenceDiagram {
  const ctx: SequenceParseContext = {
    diagram: { actors: [], messages: [], blocks: [], notes: [], boxes: [] },
    actorIds: new Set(),
    openStack: [],
    eventCount: 0,
  }

  const statements = lines.flatMap(splitSequenceStatements)
  for (let i = 1; i < statements.length; i++) {
    // Lines that no handler recognises are skipped. Standalone activate/deactivate
    // lines end up here, because activation is only rendered via +/- on messages.
    runHandlers(LINE_HANDLERS, statements[i]!, ctx)
  }

  closeOpenBoxes(ctx)
  return ctx.diagram
}

/**
 * Split a line into sequence statements at ";". Mermaid ends a statement at ";"
 * everywhere, also inside message text (NEWLINE in sequenceDiagram.jison).
 * A ";" that closes an entity code like #59; stays.
 */
function splitSequenceStatements(line: string): string[] {
  return line
    .split(/(?<!#\w+);/)
    .map(statement => statement.trim())
    .filter(statement => statement !== '')
}

/** Boxes still open at the end of the text keep the members they have. */
function closeOpenBoxes(ctx: SequenceParseContext): void {
  for (const entry of ctx.openStack.reverse()) if (entry.kind === 'box') addBox(ctx, entry)
}

function addBox({ diagram }: SequenceParseContext, box: OpenBox): void {
  if (!box.ignored && box.actorIds.length > 0) diagram.boxes.push({ title: box.title, actorIds: box.actorIds })
}

/** Order matters: the first handler that recognises the line wins. */
const LINE_HANDLERS: LineHandler<SequenceParseContext>[] = [
  handleActorDeclaration,
  handleCreate,
  handleDestroy,
  handleNote,
  handleBoxStart,
  handleBoxEnd,
  handleBlockStart,
  handleBlockDivider,
  handleBlockEnd,
  handleMessage,
]

/** `participant A as Alice`, `participant Alice`, `actor B as Bob` or `actor Bob` */
function handleActorDeclaration(line: string, ctx: SequenceParseContext): boolean {
  return declareActor(line, ctx) !== undefined
}

/** Declares the actor of a declaration line. Returns its id, undefined if the line is none. */
function declareActor(line: string, { diagram, actorIds, openStack }: SequenceParseContext): string | undefined {
  const match = line.match(/^(participant|actor)\s+(\S+?)(?:\s+as\s+(.+))?$/)
  if (!match) return undefined

  const type = match[1] as 'participant' | 'actor'
  const id = match[2]!
  const rawLabel = match[3]?.trim() ?? id
  const label = normalizeBrTags(rawLabel)
  if (!actorIds.has(id)) {
    actorIds.add(id)
    diagram.actors.push({ id, label, type })
    outerBox(openStack)?.actorIds.push(id)
  }
  return id
}

/** `create participant C` or `create actor C as Carl`: declares the actor, its box appears with the next message to it. */
function handleCreate(line: string, ctx: SequenceParseContext): boolean {
  const declaration = line.match(/^create\s+((?:participant|actor)\s.*)$/)
  if (!declaration) return false

  const known = new Set(ctx.actorIds)
  const id = declareActor(declaration[1]!, ctx)
  // An actor that exists already stays where it is, the check hooks report it.
  if (id !== undefined && !known.has(id)) ctx.pendingCreate = id
  return true
}

/** `destroy C`: the lifeline of C ends with the next message from or to it. */
function handleDestroy(line: string, ctx: SequenceParseContext): boolean {
  const match = line.match(/^destroy\s+(\S+)$/)
  if (!match) return false

  if (ctx.actorIds.has(match[1]!)) ctx.pendingDestroy = match[1]!
  return true
}

/** The box that collects participants: the first one opened, nested boxes are ignored. */
function outerBox(stack: SequenceParseContext['openStack']): OpenBox | undefined {
  return stack.find((entry): entry is OpenBox => entry.kind === 'box')
}

/** `box [Colour] [Title]` opens a group. A box inside another box is ignored. */
function handleBoxStart(line: string, ctx: SequenceParseContext): boolean {
  const match = line.match(/^box(?:\s+(.*))?$/)
  if (!match) return false

  const ignored = outerBox(ctx.openStack) !== undefined
  ctx.openStack.push({ kind: 'box', title: boxTitle(match[1] ?? ''), actorIds: [], ignored })
  return true
}

/** `end` on top of an open box closes it. Boxes without new participants are dropped. */
function handleBoxEnd(line: string, ctx: SequenceParseContext): boolean {
  const top = ctx.openStack[ctx.openStack.length - 1]
  if (line !== 'end' || top?.kind !== 'box') return false

  ctx.openStack.pop()
  addBox(ctx, top)
  return true
}

/** A colour at the start of `box` is dropped like in Mermaid; the rest is the title, on one line. */
function boxTitle(rest: string): string {
  const colourFunction = rest.match(/^(?:rgba?|hsla?)\([^)]*\)\s*(.*)$/i)
  if (colourFunction) return singleLine(colourFunction[1]!)
  const [first = '', ...others] = rest.trim().split(/\s+/)
  return singleLine(CSS_COLOR_NAMES.has(first.toLowerCase()) ? others.join(' ') : rest)
}

/** Label of a block or divider: `<br/>` stays a line break, every line is trimmed and empty lines are dropped. */
function blockLabel(text: string): string {
  return normalizeBrTags(text.trim()).split('\n').map(line => line.trim()).filter(Boolean).join('\n')
}

function singleLine(text: string): string {
  return normalizeBrTags(text.trim()).replace(/\s*\n\s*/g, ' ').trim()
}

/** `Note left of A: text`, `Note right of A: text` or `Note over A,B: text` */
function handleNote(line: string, { diagram, actorIds, eventCount }: SequenceParseContext): boolean {
  const match = line.match(/^Note\s+(left of|right of|over)\s+([^:]+):\s*(.+)$/i)
  if (!match) return false

  const posStr = match[1]!.toLowerCase()
  const actorsStr = match[2]!.trim()
  const text = normalizeBrTags(match[3]!.trim())
  const noteActorIds = actorsStr.split(',').map(s => s.trim())

  for (const aid of noteActorIds) {
    ensureActor(diagram, actorIds, aid)
  }

  let position: 'left' | 'right' | 'over' = 'over'
  if (posStr === 'left of') position = 'left'
  else if (posStr === 'right of') position = 'right'

  diagram.notes.push({
    actorIds: noteActorIds,
    text,
    position,
    afterIndex: diagram.messages.length - 1,
    eventCount,
  })
  return true
}

/** Opens a block: `loop`, `alt`, `opt`, `par`, `critical`, `break` or `rect` */
function handleBlockStart(line: string, ctx: SequenceParseContext): boolean {
  const match = line.match(/^(loop|alt|opt|par|critical|break|rect)(?:\s+(.*))?$/)
  if (!match) return false

  const { diagram, openStack } = ctx
  const blockType = match[1] as Block['type']
  const rawBlockLabel = match[2]?.trim() ?? ''
  openStack.push({
    kind: 'block',
    type: blockType,
    label: blockLabel(rawBlockLabel),
    startIndex: diagram.messages.length,
    dividers: [],
    openSeq: ctx.eventCount++,
    dividerSeq: [],
  })
  return true
}

/** `else`, `and` or `option` (in `critical`) inside an open block starts a new branch. Outside a block the line is not handled. */
function handleBlockDivider(line: string, ctx: SequenceParseContext): boolean {
  const { diagram, openStack } = ctx
  const match = line.match(/^(else|and|option)(?:\s+(.*))?$/)
  const block = openStack[openStack.length - 1]
  if (!match || block?.kind !== 'block') return false

  const rawDividerLabel = match[2]?.trim() ?? ''
  block.dividerSeq.push(ctx.eventCount++)
  block.dividers.push({
    index: diagram.messages.length,
    label: blockLabel(rawDividerLabel),
  })
  return true
}

/** `end` closes the innermost open block. Outside a block the line is not handled. */
function handleBlockEnd(line: string, ctx: SequenceParseContext): boolean {
  const { diagram, openStack } = ctx
  const completed = openStack[openStack.length - 1]
  if (line !== 'end' || completed?.kind !== 'block') return false

  openStack.pop()
  diagram.blocks.push({
    type: completed.type,
    label: completed.label,
    startIndex: completed.startIndex,
    endIndex: diagram.messages.length - 1, // one before startIndex for an empty block
    dividers: completed.dividers,
    openSeq: completed.openSeq,
    dividerSeq: completed.dividerSeq,
    endSeq: ctx.eventCount++,
  })
  return true
}

/** `FROM ARROW TO: LABEL`, with ARROW one of `->>`, `-->>`, `<<->>`, `<<-->>`, `-)`, `--)`, `-x`, `--x`, `->`, `-->` and an optional +/- before TO */
function handleMessage(line: string, ctx: SequenceParseContext): boolean {
  const match = line.match(
    /^(\S+?)\s*(<<--?>>|--?>>|--?>|--?[)x])\s*([+-]?)(\S+?)\s*:\s*(.+)$/
  )
  if (!match) return false

  addMessage(ctx, match)
  return true
}

/** Add a message from a matched arrow line. Groups: FROM, ARROW, activation mark, TO, LABEL. */
function addMessage(ctx: SequenceParseContext, match: RegExpMatchArray): void {
  const { diagram, actorIds } = ctx
  const from = match[1]!
  const arrow = match[2]!
  const activationMark = match[3]
  const to = match[4]!
  const label = normalizeBrTags(match[5]!.trim())

  // Ensure both actors exist
  ensureActor(diagram, actorIds, from)
  ensureActor(diagram, actorIds, to)

  // Determine line style and arrow head from the arrow operator
  const lineStyle = arrow.includes('--') ? 'dashed' : 'solid'
  const msg: Message = { from, to, label, lineStyle, arrowHead: headOf(arrow) }
  if (arrow.startsWith('<<')) msg.bothEnds = true
  // Activation/deactivation via +/- prefix on target
  if (activationMark === '+') msg.activate = true
  if (activationMark === '-') msg.deactivate = true

  diagram.messages.push(msg)
  settleLifecycle(ctx, diagram.messages.length - 1)
}

/**
 * The message after `create` or `destroy` settles it. A created actor must be
 * the receiver (a message to itself does not make a box appear); a destroyed
 * one may be sender or receiver. Any other message leaves the actor as it was.
 */
function settleLifecycle(ctx: SequenceParseContext, m: number): void {
  const msg = ctx.diagram.messages[m]!
  const find = (id: string) => ctx.diagram.actors.find(actor => actor.id === id)!
  const created = ctx.pendingCreate
  if (created !== undefined && msg.to === created && msg.from !== created) find(created).createdAt = m
  const destroyed = ctx.pendingDestroy
  if (destroyed !== undefined && (msg.from === destroyed || msg.to === destroyed)) find(destroyed).destroyedAt = m
  ctx.pendingCreate = undefined
  ctx.pendingDestroy = undefined
}

/** "x" = cross, ">>" = filled, ")" = open, a lone ">" = no head */
function headOf(arrow: string): ArrowHead {
  if (arrow.endsWith('x')) return 'cross'
  if (arrow.includes('>>')) return 'filled'
  return arrow.endsWith(')') ? 'open' : 'none'
}

/** Ensure an actor exists, creating a default participant if not */
function ensureActor(diagram: SequenceDiagram, actorIds: Set<string>, id: string): void {
  if (!actorIds.has(id)) {
    actorIds.add(id)
    diagram.actors.push({ id, label: id, type: 'participant' })
  }
}
