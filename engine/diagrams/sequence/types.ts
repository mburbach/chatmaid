// ============================================================================
// Sequence diagram types
//
// Models the parsed and positioned representations of a Mermaid sequence diagram.
// Sequence diagrams show actor interactions over time (vertical timeline).
// ============================================================================

/** Parsed sequence diagram — logical structure from mermaid text */
export interface SequenceDiagram {
  /** Ordered list of actors/participants */
  actors: Actor[]
  /** Messages between actors in chronological order */
  messages: Message[]
  /** Structural blocks (loop, alt, opt, par, critical) */
  blocks: Block[]
  /** Notes attached to actors */
  notes: Note[]
  /** Participant groups (`box`) */
  boxes: SequenceBox[]
}

export interface SequenceBox {
  /** Title, empty when the box has none */
  title: string
  /** Actors declared inside the box */
  actorIds: string[]
}

interface Actor {
  id: string
  label: string
  /** 'participant' renders as a box, 'actor' renders as a stick figure */
  type: 'participant' | 'actor'
  /** Index of the message that creates the actor (`create`), its box then stands in that row */
  createdAt?: number
  /** Index of the message after which the lifeline ends in a cross (`destroy`) */
  destroyedAt?: number
}

/** End of a message line: no head (`->`, `-->`), filled (closed) head, open head, or cross (`-x`, `--x`). */
export type ArrowHead = 'none' | 'filled' | 'open' | 'cross'

export interface Message {
  from: string
  to: string
  label: string
  /** Arrow style: solid line or dashed line */
  lineStyle: 'solid' | 'dashed'
  arrowHead: ArrowHead
  /** Bidirectional arrow (`<<->>`, `<<-->>`): the start carries a filled head as well */
  bothEnds?: boolean
  /** Activate the target lifeline (+) */
  activate?: boolean
  /** Deactivate the source lifeline (-) */
  deactivate?: boolean
}

export interface Block {
  /** Block type keyword */
  type: 'loop' | 'alt' | 'opt' | 'par' | 'critical' | 'break' | 'rect'
  /** Label for the block header */
  label: string
  /** Index of the first message inside this block */
  startIndex: number
  /** Index of the last message inside this block (inclusive); startIndex - 1 for a block without messages */
  endIndex: number
  /** For alt/par blocks: indices where "else"/"and" dividers appear (message indices) */
  dividers: Array<{ index: number; label: string }>
  /** Source position of the opening, of each divider and of `end` among all block events (see Note.eventCount). */
  openSeq: number
  dividerSeq: number[]
  endSeq: number
}

export interface Note {
  /** Which actor(s) the note is attached to */
  actorIds: string[]
  /** Note text content */
  text: string
  /** Position relative to the actor(s) */
  position: 'left' | 'right' | 'over'
  /** Message index after which this note appears */
  afterIndex: number
  /** Number of block events (opening, divider, end) before the note in the source. */
  eventCount: number
}

// ============================================================================
// Positioned sequence diagram — ready for SVG rendering
// ============================================================================

/** Vertical dashed line from actor to bottom of diagram */
export interface Lifeline {
  actorId: string
  x: number
  topY: number
  bottomY: number
}

/** Narrow rectangle on a lifeline showing active processing */
export interface Activation {
  actorId: string
  x: number
  topY: number
  bottomY: number
  width: number
}
