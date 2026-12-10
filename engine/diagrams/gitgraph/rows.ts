// ============================================================================
// GitGraph rows
//
// Every commit takes one row. The branches created from a commit leave its
// lane in a fork row right after it, all in the same row.
// A lane exists from its first row to its last use; a merge or a fork uses
// the lane it takes from or leaves.
// ============================================================================

import type { GitGraph } from './types.js'

export type Row =
  /** Branches leave the lane `parent` in the row right after the commit they were created from. */
  | { kind: 'fork'; branches: number[]; parent: number }
  | { kind: 'commit'; commit: number }

/** The branches with a commit of their own that were created from `commit`. */
function forkedAt(graph: GitGraph, commit: number): number[] {
  const hasCommit = (branch: number) => graph.commits.some(c => c.branch === branch)
  return graph.branches.flatMap((b, index) => (b.forkCommit === commit && hasCommit(index) ? [index] : []))
}

/** The rows from the oldest commit to the newest. */
export function buildRows(graph: GitGraph): Row[] {
  const rows: Row[] = []
  graph.commits.forEach((commit, index) => {
    rows.push({ kind: 'commit', commit: index })
    const branches = forkedAt(graph, index)
    if (branches.length > 0) rows.push({ kind: 'fork', branches, parent: commit.branch })
  })
  return rows
}

/** The first and last row a lane is drawn in. */
export interface Span {
  start: number
  end: number
}

/** The branch indexes a row draws on. */
function lanesOfRow(row: Row, graph: GitGraph): number[] {
  if (row.kind === 'fork') return [...row.branches, row.parent]
  const commit = graph.commits[row.commit]!
  return commit.mergedFrom === undefined ? [commit.branch] : [commit.branch, commit.mergedFrom]
}

/** The span of each branch that has any row; a branch without a commit has none. */
export function laneSpans(graph: GitGraph, rows: readonly Row[]): (Span | undefined)[] {
  const spans: (Span | undefined)[] = graph.branches.map(() => undefined)
  rows.forEach((row, index) => {
    for (const lane of lanesOfRow(row, graph)) {
      const span = spans[lane]
      if (span) span.end = index
      else spans[lane] = { start: index, end: index }
    }
  })
  return spans
}
