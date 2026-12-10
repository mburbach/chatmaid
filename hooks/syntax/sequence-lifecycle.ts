// Message texts adapted from zombie-mermaid (github.com/dfadler/zombie-mermaid, commit dc99060), MIT License, Copyright (c) 2026 Craft Docs, Copyright (c) 2026 Dustin Fadler.
//
// Checks for `create` and `destroy` in sequence diagrams: each one needs the
// message right after it, and an id is created only once.

import { hintAt } from './common.js'
import type { SourceLine, SyntaxHint } from './hint.js'

const CREATE = /^create\s+(?:participant|actor)\s+(\S+?)(?:\s+as\s+.+)?$/
/** `participant A` or `actor A as Alice`; group 1 is the id. */
export const DECLARATION = /^(?:participant|actor)\s+(\S+?)(?:\s+as\s+.+)?$/
const DESTROY = /^destroy\s+(\S+)$/
const MESSAGE = /^(\S+?)\s*(?:<<--?>>|--?>>|--?>|--?[)x])\s*[+-]?(\S+?)\s*:/

/** A `create` or `destroy` that waits for its message. */
interface Pending {
  id: string
  src: SourceLine
}

const SAME_ID_MESSAGE =
  "It is not possible to have actors with the same id, even if one is destroyed before the next is created. Use 'AS' aliases to simulate the behavior"

function createdMessage(id: string): string {
  return `The created participant ${id} does not have an associated creating message after its declaration. Please check the sequence diagram.`
}

function destroyedMessage(id: string): string {
  return `The destroyed participant ${id} does not have an associated destroying message after its declaration. Please check the sequence diagram.`
}

function selfCreateMessage(id: string): string {
  return `The message from ${id} to itself right after "create ${id}" does not create the participant, its box stays at the top of the diagram.`
}

/** The message right after `create` must go to the new participant, after `destroy` it may come from or go to it. */
function resolveCreate(pending: Pending, from: string, to: string): SyntaxHint[] {
  if (to !== pending.id) return [hintAt(pending.src, createdMessage(pending.id))]
  return from === to ? [hintAt(pending.src, selfCreateMessage(pending.id))] : []
}

function resolveDestroy(pending: Pending, from: string, to: string): SyntaxHint[] {
  return pending.id === from || pending.id === to ? [] : [hintAt(pending.src, destroyedMessage(pending.id))]
}

function destroyedBeforeKnownMessage(id: string): string {
  return `The participant ${id} is destroyed but was never declared or created before.`
}

function usedAfterDestroyMessage(id: string): string {
  return `The participant ${id} is used after it was destroyed.`
}

/** What the lifecycle check knows while it reads the lines top to bottom. */
interface Lifecycle {
  /** Ids declared, created or used in a message so far. */
  known: Set<string>
  /** Ids whose destroying message has been seen. */
  destroyed: Set<string>
  create?: Pending
  destroy?: Pending
}

function startCreate(state: Lifecycle, id: string, src: SourceLine): SyntaxHint[] {
  const hints: SyntaxHint[] = []
  if (state.known.has(id)) hints.push(hintAt(src, SAME_ID_MESSAGE))
  // A second `create` replaces the first one, which then has no message.
  if (state.create) hints.push(hintAt(state.create.src, createdMessage(state.create.id)))
  state.known.add(id)
  state.destroyed.delete(id)
  state.create = { id, src }
  return hints
}

function startDestroy(state: Lifecycle, id: string, src: SourceLine): SyntaxHint[] {
  const hints: SyntaxHint[] = []
  if (!state.known.has(id)) hints.push(hintAt(src, destroyedBeforeKnownMessage(id)))
  if (state.destroy) hints.push(hintAt(state.destroy.src, destroyedMessage(state.destroy.id)))
  state.destroy = { id, src }
  return hints
}

function readMessage(state: Lifecycle, src: SourceLine, from: string, to: string): SyntaxHint[] {
  const hints = [from, to]
    .filter((id, index, ids) => state.destroyed.has(id) && ids.indexOf(id) === index)
    .map(id => hintAt(src, usedAfterDestroyMessage(id)))
  if (state.create) hints.push(...resolveCreate(state.create, from, to))
  if (state.destroy) {
    hints.push(...resolveDestroy(state.destroy, from, to))
    state.destroyed.add(state.destroy.id)
  }
  state.create = state.destroy = undefined
  state.known.add(from).add(to)
  return hints
}

function readLine(state: Lifecycle, src: SourceLine): SyntaxHint[] {
  const text = src.text.trim()
  const created = text.match(CREATE)?.[1]
  if (created !== undefined) return startCreate(state, created, src)
  const destroyed = text.match(DESTROY)?.[1]
  if (destroyed !== undefined) return startDestroy(state, destroyed, src)
  const declared = text.match(DECLARATION)?.[1]
  if (declared !== undefined) {
    state.known.add(declared)
    return []
  }
  const message = text.match(MESSAGE)
  return message ? readMessage(state, src, message[1] ?? '', message[2] ?? '') : []
}

export function lifecycleHints(lines: SourceLine[]): SyntaxHint[] {
  const state: Lifecycle = { known: new Set(), destroyed: new Set() }
  const hints = lines.flatMap(src => readLine(state, src))
  if (state.create) hints.push(hintAt(state.create.src, createdMessage(state.create.id)))
  if (state.destroy) hints.push(hintAt(state.destroy.src, destroyedMessage(state.destroy.id)))
  return hints
}
