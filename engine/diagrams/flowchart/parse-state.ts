import type { MermaidGraph, MermaidNode, MermaidSubgraph, Direction, StateNote } from './types.js'
import { resolveSubgraphEndpoints } from './parse-frame-ends.js'
import { checkBudget, checkEdgeCount, checkNestingDepth } from '../../core/budget.js'
import { markdownLabel } from '../../core/markdown-label.js'
import {
  createEmptyGraph, handleLinkStyle, closeInnermostScope, registerNode, defineNode,
  DIRECTION_LINE_REGEX, NODE_ID, idRegex, type GraphScope,
} from './parse-shared.js'
import { anchorFrameEdges } from './parse-state-hooks.js'
import { readNoteAt } from './parse-state-notes.js'
import { declareBare, bindDeclared, claimBare, type BareDeclarations } from './parse-state-bare.js'
import { runHandlers, type LineHandler } from '../../core/line-handlers.js'

// ============================================================================
// State diagram parser
//
// Supported syntax:
//   stateDiagram-v2
//   s1 : Description
//   state "Description" as s1
//   s1  or  state s1      (bare state, no edge needed; it belongs where a
//                          transition names it first, see parse-state-bare.ts)
//   state s1 <<choice>>   (also <<fork>> and <<join>>: drawn as a plain state)
//   s1 --> s2 : label
//   [*] --> s1            (start pseudostate)
//   s1 --> [*]            (end pseudostate)
//   note right of s1 : Text   (see parse-state-notes.ts)
//   state CompositeState {
//     inner1 --> inner2
//   }                     (an empty one is drawn as an empty frame)
//
// Composite states are collected as subgraphs (scope.stack).
// State IDs follow the flowchart's NODE_ID, so "a.b" and "my-state" are one ID.
// ============================================================================

const COMPOSITE_START_REGEX = idRegex(String.raw`^state\s+(?:"([^"]+)"\s+as\s+)?(${NODE_ID})\s*\{$`)
const STATE_ALIAS_REGEX = idRegex(String.raw`^state\s+"([^"]+)"\s+as\s+(${NODE_ID})\s*$`)
const ENDPOINT = String.raw`(\[\*\]|${NODE_ID})`
const TRANSITION_REGEX = idRegex(String.raw`^${ENDPOINT}\s*(-->)\s*${ENDPOINT}(?:\s*:\s*(.+))?$`)
const DESCRIPTION_REGEX = idRegex(String.raw`^(${NODE_ID})\s*:\s*(.+)$`)
const PSEUDO_DECLARATION_REGEX = idRegex(String.raw`^state\s+(${NODE_ID})\s*<<(choice|fork|join)>>$`)
const BARE_STATE_REGEX = idRegex(String.raw`^(?:state\s+)?(${NODE_ID})$`)
/** Keywords that stand alone on a line by mistake are no state. */
const NOT_A_BARE_STATE = new Set(['state', 'note', 'end', 'direction', 'classDef', 'class', 'style', 'hide', 'scale'])

/** Parsing state: the graph, the open composite states and the pseudostate counters. */
interface StateContext extends GraphScope {
  /** Counters for unique [*] pseudostate IDs */
  startCount: number
  endCount: number
  /** Declared choice/fork/join states that no transition has used yet: they take their place in the order at first use, like a plain state */
  pending: Map<string, PendingPseudo>
  /** Bare declarations that no transition has named yet: they may still move to the frame of their first transition */
  bare: BareDeclarations
}

interface PendingPseudo {
  shape: 'state-choice' | 'state-fork' | 'state-join'
  stack: GraphScope['stack']
}

/** Parse a state diagram; `lines[0]` is the header. */
export function parseStateDiagram(lines: string[]): MermaidGraph {
  const ctx: StateContext = {
    graph: createEmptyGraph('TD'),
    stack: [],
    startCount: 0,
    endCount: 0,
    pending: new Map(),
    bare: new Map(),
  }

  for (let i = 1; i < lines.length; i++) {
    const read = readNoteAt(lines, i)
    if (read) {
      addNote(ctx, read.note)
      i += read.lineCount - 1
    } else {
      checkBudget()
      runHandlers(STATE_LINE_HANDLERS, lines[i]!, ctx)
    }
  }

  flushPending(ctx)
  resolveSubgraphEndpoints(ctx.graph, 'rounded')
  anchorFrameEdges(ctx.graph)
  return ctx.graph
}

/** Keep the note and, like Mermaid, create the state it belongs to if it is not known yet. */
function addNote(ctx: StateContext, note: StateNote): void {
  registerNode(ctx, { id: note.target, label: note.target, shape: 'rounded' })
  ctx.graph.notes.push(note)
}

/** Order matters: the first handler that recognises the line wins. Other lines are ignored. */
const STATE_LINE_HANDLERS: LineHandler<StateContext>[] = [
  handleDirection,
  handleLinkStyle,
  handleCompositeStart,
  handleCompositeEnd,
  handleStateAlias,
  handlePseudoDeclaration,
  handleTransition,
  handleStateDescription,
  handleBareState,
]

/** `direction LR` — applies to the open composite state, else to the whole graph */
function handleDirection(line: string, { graph, stack }: StateContext): boolean {
  const match = line.match(DIRECTION_LINE_REGEX)
  if (!match) return false
  const direction = match[1]!.toUpperCase() as Direction
  if (stack.length > 0) {
    stack[stack.length - 1]!.direction = direction
  } else {
    graph.direction = direction
  }
  return true
}

/** `state CompositeState {` */
function handleCompositeStart(line: string, ctx: StateContext): boolean {
  const match = line.match(COMPOSITE_START_REGEX)
  if (!match) return false

  const id = match[2]!
  const sg: MermaidSubgraph = { id, label: match[1] ?? labelOfEarlierNode(ctx, id), nodeIds: [], children: [] }
  ctx.stack.push(sg)
  checkNestingDepth(ctx.stack.length)
  return true
}

/**
 * The title for a composite state that has no alias of its own: the label an
 * earlier `state "Title" as ID` or `ID : Title` gave the same ID, else the ID.
 * The earlier node itself is dropped when the text is read (see parse-frame-ends.ts).
 */
function labelOfEarlierNode(ctx: StateContext, id: string): string {
  return ctx.graph.nodes.get(id)?.label || id
}

function handleCompositeEnd(line: string, ctx: StateContext): boolean {
  if (line !== '}') return false
  fillIfEmpty(ctx)
  closeInnermostScope(ctx)
  return true
}

/**
 * An empty composite state gets a blank filler node, so that it is laid out and
 * drawn as a frame like any other (see shapes/blank.ts). A choice, fork or
 * join declared in it and not yet used is the content of the frame: it takes
 * its place now, the frame needs no filler then.
 */
function fillIfEmpty(ctx: StateContext): void {
  const sg = ctx.stack.at(-1)
  if (!sg || sg.nodeIds.length > 0 || sg.children.length > 0) return
  const declared = [...ctx.pending].filter(([, pending]) => pending.stack.at(-1) === sg)
  for (const [id, pending] of declared) placePending(ctx, id, pending)
  if (declared.length === 0) registerNode(ctx, { id: `[filler ${sg.id}]`, label: '', shape: 'blank' })
}

const PSEUDO_SHAPES = { choice: 'state-choice', fork: 'state-fork', join: 'state-join' } as const

/** `state c <<choice>>` (or fork, join): the kind is kept; only choice has its own drawing so far */
function handlePseudoDeclaration(line: string, ctx: StateContext): boolean {
  const match = line.match(PSEUDO_DECLARATION_REGEX)
  if (!match) return false
  const kind = match[2] as 'choice' | 'fork' | 'join'
  const id = match[1]!
  const shape = PSEUDO_SHAPES[kind]
  bindDeclared(ctx, id)
  if (ctx.graph.nodes.has(id)) defineNode(ctx, pseudoNode(ctx, id, shape))
  else ctx.pending.set(id, { shape, stack: [...ctx.stack] })
  return true
}

/** Declarations never used by a transition are drawn as states of their own, in the scope they were declared in. */
function flushPending(ctx: StateContext): void {
  for (const [id, pending] of [...ctx.pending]) placePending(ctx, id, pending)
}

/** Put a declared state into the graph, in the scope of its declaration, not of the transition that uses it first. */
function placePending(ctx: StateContext, id: string, { shape, stack }: PendingPseudo): void {
  ctx.pending.delete(id)
  defineNode({ graph: ctx.graph, stack }, pseudoNode(ctx, id, shape))
}

/** The node of a declared choice, fork or join: it keeps the description an earlier line gave it, else its ID is its name. */
function pseudoNode(ctx: StateContext, id: string, shape: PendingPseudo['shape']): MermaidNode {
  return { id, label: ctx.graph.nodes.get(id)?.label || id, shape }
}

/** `state "Description" as s1` (without brace) */
function handleStateAlias(line: string, ctx: StateContext): boolean {
  const match = line.match(STATE_ALIAS_REGEX)
  if (!match) return false
  bindDeclared(ctx, match[2]!)
  registerNode(ctx, { id: match[2]!, label: markdownLabel(match[1]!), shape: 'rounded' })
  return true
}

/** `s1 --> s2`, `s1 --> s2 : label` or `[*] --> s1` */
function handleTransition(line: string, ctx: StateContext): boolean {
  const match = line.match(TRANSITION_REGEX)
  if (!match) return false

  const rawLabel = match[4]?.trim()
  const sourceId = resolveEndpoint(ctx, match[1]!, 'start')
  const targetId = resolveEndpoint(ctx, match[3]!, 'end')

  checkEdgeCount(ctx.graph.edges.length + 1)
  ctx.graph.edges.push({
    source: sourceId,
    target: targetId,
    label: rawLabel ? markdownLabel(rawLabel) : undefined,
    style: 'solid',
    startEnd: 'none',
    endEnd: 'arrow',
  })
  return true
}

/**
 * Turn a transition endpoint into a node ID and make sure the node exists.
 * Each [*] gets a unique pseudostate ID. A composite state gets a node too, which is dropped at the end.
 */
function resolveEndpoint(ctx: StateContext, id: string, role: 'start' | 'end'): string {
  if (id === '[*]') {
    const count = role === 'start' ? ++ctx.startCount : ++ctx.endCount
    const pseudoId = `_${role}${count > 1 ? count : ''}`
    registerNode(ctx, { id: pseudoId, label: '', shape: role === 'start' ? 'state-start' : 'state-end' })
    return pseudoId
  }
  const pending = ctx.pending.get(id)
  if (pending) placePending(ctx, id, pending)
  else {
    claimBare(ctx, id)
    registerNode(ctx, { id, label: id, shape: 'rounded' })
  }
  return id
}

/** `s1 : Description` */
function handleStateDescription(line: string, ctx: StateContext): boolean {
  const match = line.match(DESCRIPTION_REGEX)
  if (!match) return false
  bindDeclared(ctx, match[1]!)
  registerNode(ctx, { id: match[1]!, label: markdownLabel(match[2]!.trim()), shape: 'rounded' })
  return true
}

/** `s1` or `state s1`: a state without description or edge, as Mermaid draws it */
function handleBareState(line: string, ctx: StateContext): boolean {
  const match = line.match(BARE_STATE_REGEX)
  if (!match || NOT_A_BARE_STATE.has(match[1]!)) return false
  // A choice, fork or join declared before keeps its own place
  if (!ctx.pending.has(match[1]!)) declareBare(ctx, match[1]!)
  return true
}
