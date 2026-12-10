// ============================================================================
// GitGraph parser
//
// Parses Mermaid gitGraph syntax into a typed GitGraph.
//
//   gitGraph [LR | TB | BT][:]
//   commit [id: "x"] [tag: "x"] [type: NORMAL | REVERSE | HIGHLIGHT]
//   branch name [order: n]       — creates the branch and checks it out
//   checkout name | switch name
//   merge name [id: "x"] [tag: "x"]
//   cherry-pick id: "x"
//
// Options not named here (msg:) are ignored. Lines that name an unknown
// branch or commit are left out with a warning.
// ============================================================================

import type { Commit, CommitKind, GitGraph } from './types.js'
import { runHandlers, type LineHandler } from '../../core/line-handlers.js'
import { readOptions, unquote } from './options.js'
import { DEFAULT_CONFIG, type GitGraphConfig } from './config.js'
import { clip } from '../../core/clip.js'

/** Called with the message and the index of the offending line in the parsed lines. */
export type Warn = ((message: string, lineIndex: number) => void) | undefined

interface ParseState {
  graph: GitGraph
  /** Index of the checked-out branch. */
  current: number
  /** The last commit of each branch, by branch index. */
  heads: (number | undefined)[]
  lineIndex: number
  warn: Warn
}

/** Parse a Mermaid gitGraph from preprocessed lines (trimmed, no comments). */
export function parseGitGraph(lines: string[], warn?: Warn, config: GitGraphConfig = DEFAULT_CONFIG): GitGraph {
  const [header = '', ...body] = lines
  const direction = header.match(/^gitGraph\b\s*(\w*)/i)?.[1]?.toUpperCase() === 'BT' ? 'up' : 'down'
  const graph: GitGraph = {
    direction,
    branches: [{ name: config.mainBranchName, order: config.mainBranchOrder, forkCommit: undefined }],
    commits: [],
    showBranches: config.showBranches,
    showCommitLabels: config.showCommitLabel,
  }
  const state: ParseState = { graph, current: 0, heads: [undefined], lineIndex: 0, warn }
  body.forEach((line, i) => {
    state.lineIndex = i + 1
    if (!runHandlers(LINE_HANDLERS, line, state)) report(state, `Line not understood, left out: "${clip(line)}"`)
  })
  return graph
}

/** Order matters: the first handler that recognises the line wins. */
const LINE_HANDLERS: LineHandler<ParseState>[] = [
  handleCommit,
  handleBranch,
  handleCheckout,
  handleMerge,
  handleCherryPick,
]

function report(state: ParseState, message: string): void {
  state.warn?.(message, state.lineIndex)
}

function branchIndex(state: ParseState, name: string): number {
  return state.graph.branches.findIndex(branch => branch.name === name)
}

/** Add a commit to the checked-out branch and make it the branch's head. */
function addCommit(state: ParseState, fields: Pick<Commit, 'kind' | 'label' | 'tag'> & { id?: string; mergedFrom?: number }): void {
  const { graph } = state
  if (fields.id !== undefined && graph.commits.some(commit => commit.id === fields.id)) {
    report(state, `Commit id "${clip(fields.id)}" is used twice`)
  }
  graph.commits.push({ id: undefined, mergedFrom: undefined, ...fields, branch: state.current })
  state.heads[state.current] = graph.commits.length - 1
}

const COMMIT_TYPES: Record<string, CommitKind> = { NORMAL: 'normal', REVERSE: 'reverse', HIGHLIGHT: 'highlight' }

/** The kind named by `type:`, normal when missing or unknown. */
function commitKind(type: string | undefined): CommitKind {
  return COMMIT_TYPES[type?.toUpperCase() ?? ''] ?? 'normal'
}

/** The label of a commit without an id: its number in the history, so the picture stays stable. */
function numberLabel(state: ParseState): string {
  return String(state.graph.commits.length)
}

/** `commit [id: "x"] [tag: "x"] [type: HIGHLIGHT]` */
function handleCommit(line: string, state: ParseState): boolean {
  const match = line.match(/^commit(?:\s+(.*))?$/i)
  if (!match) return false
  const { values } = readOptions(match[1] ?? '')
  addCommit(state, { id: values.get('id'), kind: commitKind(values.get('type')), label: values.get('id') ?? numberLabel(state), tag: values.get('tag') })
  return true
}

/** `branch name [order: n]` creates the branch and checks it out. */
function handleBranch(line: string, state: ParseState): boolean {
  const match = line.match(/^branch\s+(.+)$/i)
  if (!match) return false
  const { values, rest } = readOptions(match[1]!)
  const name = unquote(rest)
  if (branchIndex(state, name) >= 0) {
    report(state, `Branch "${clip(name)}" exists already, left out`)
    return true
  }
  const { branches } = state.graph
  const head = state.heads[state.current]
  const order = Number(values.get('order') ?? 0)
  branches.push({
    name,
    order: Number.isNaN(order) ? 0 : order,
    forkCommit: head,
  })
  state.heads.push(head)
  state.current = branches.length - 1
  return true
}

/** `checkout name` or `switch name` */
function handleCheckout(line: string, state: ParseState): boolean {
  const match = line.match(/^(?:checkout|switch)\s+(.+)$/i)
  if (!match) return false
  const name = unquote(match[1]!.trim())
  const index = branchIndex(state, name)
  if (index < 0) report(state, `Checkout of unknown branch "${clip(name)}", left out`)
  else state.current = index
  return true
}

/** `merge name [id: "x"] [tag: "x"]` adds a merge commit to the checked-out branch. */
function handleMerge(line: string, state: ParseState): boolean {
  const match = line.match(/^merge\s+(.+)$/i)
  if (!match) return false
  const { values, rest } = readOptions(match[1]!)
  const name = unquote(rest)
  const source = mergeSource(state, name)
  if (source === undefined) return true
  const lane = state.graph.commits[source]!.branch
  addCommit(state, {
    kind: 'merge',
    id: values.get('id'),
    label: values.get('id') ?? `merge ${name}`,
    tag: values.get('tag'),
    mergedFrom: lane === state.current ? undefined : lane,
  })
  return true
}

/** The head commit of the branch to merge, undefined (with a warning) if it cannot be merged. */
function mergeSource(state: ParseState, name: string): number | undefined {
  const index = branchIndex(state, name)
  if (index < 0) report(state, `Merge of unknown branch "${clip(name)}", left out`)
  else if (index === state.current) report(state, `Branch "${clip(name)}" cannot be merged into itself, left out`)
  else if (!state.graph.commits.some(commit => commit.branch === index)) {
    report(state, `Branch "${clip(name)}" has no commit of its own to merge, left out`)
  }
  else return state.heads[index]
  return undefined
}

/** `cherry-pick id: "x"` copies commit x onto the checked-out branch. */
function handleCherryPick(line: string, state: ParseState): boolean {
  const match = line.match(/^cherry-pick(?:\s+(.*))?$/i)
  if (!match) return false
  const { values } = readOptions(match[1] ?? '')
  const id = values.get('id') ?? ''
  const picked = state.graph.commits.find(commit => commit.id === id)
  if (!picked) report(state, `Cherry-pick of unknown commit "${clip(id)}", left out`)
  else if (picked.branch === state.current) report(state, `Commit "${clip(id)}" is on the checked-out branch already, cherry-pick left out`)
  else addCommit(state, { kind: 'cherry-pick', label: `cherry-pick ${id}`, tag: values.get('tag') })
  return true
}
