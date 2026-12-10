import type { MermaidSubgraph } from './types.js'
import { registerNode, type GraphScope } from './parse-shared.js'

// ============================================================================
// Bare state declarations of a state diagram
//
//   state c      or      c
//
// Like Mermaid, a bare name does not tie the state to the composite state it
// is written in: the state belongs where a transition names it first. A state
// that no transition names stays in the frame of its declaration. A
// declaration with content (`state "Text" as c`, `c : Text`, `state c <<choice>>`)
// binds the state to its frame at once, so it is not tracked here.
//
// The state is placed when it is declared, so it keeps its place in the order
// of its frame; the first transition may take it out again (`claimBare`).
// ============================================================================

/** Where a bare declaration stands: the composite state it is written in, null for the top level. */
export type BareDeclarations = Map<string, MermaidSubgraph | null>

/** What the functions of this file need of the parser state. */
export interface BareScope extends GraphScope {
  bare: BareDeclarations
}

/** `state c` or `c`: place the state in the current frame. A state that is known already stays where it is. */
export function declareBare(scope: BareScope, id: string): void {
  if (scope.graph.nodes.has(id)) return
  registerNode(scope, { id, label: id, shape: 'rounded' })
  scope.bare.set(id, scope.stack.at(-1) ?? null)
}

/** A declaration with content has bound the state to its frame: no transition may take it elsewhere. */
export function bindDeclared(scope: BareScope, id: string): void {
  scope.bare.delete(id)
}

/**
 * A transition names the state: if it was declared bare in another frame, the
 * state now belongs to the frame of this transition. A closed frame that is
 * left without content gets a blank filler, like an empty composite state.
 */
export function claimBare(scope: BareScope, id: string): void {
  const declared = scope.bare.get(id)
  if (declared === undefined) return
  scope.bare.delete(id)
  const current = scope.stack.at(-1) ?? null
  if (declared === current) return
  if (declared) {
    declared.nodeIds = declared.nodeIds.filter(nodeId => nodeId !== id)
    if (!scope.stack.includes(declared)) fillIfEmptyAfterMove(scope, declared)
  }
}

/** The closed frame lost its only content to a transition outside: it stays a frame, with a blank filler. */
function fillIfEmptyAfterMove(scope: GraphScope, frame: MermaidSubgraph): void {
  if (frame.nodeIds.length > 0 || frame.children.length > 0) return
  registerNode({ graph: scope.graph, stack: [frame] }, { id: `[filler ${frame.id}]`, label: '', shape: 'blank' })
}
