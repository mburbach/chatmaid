// ============================================================================
// GitGraph types
//
// What the parser produces: the branches in the order they were created and
// the commits in the order of the source. A commit knows its branch, a
// branch knows the branch it was forked from.
// ============================================================================

/** How the history is drawn: oldest commit at the top (down) or at the bottom (up). */
export type Direction = 'down' | 'up'

/** The kind of a commit; it decides the symbol. */
export type CommitKind = 'normal' | 'reverse' | 'highlight' | 'merge' | 'cherry-pick'

export interface Commit {
  /** The id given with `id:`, undefined for a commit without one; cherry-pick finds commits by it. */
  id: string | undefined
  /** The text right of the commit: its id, or what the commit is. */
  label: string
  kind: CommitKind
  tag: string | undefined
  /** Index into GitGraph.branches. */
  branch: number
  /** For a merge: the branch whose lane the merged history comes from, if it is another lane. */
  mergedFrom: number | undefined
}

export interface Branch {
  name: string
  /** Position among the lanes, lower is further left. Equal orders keep creation order. */
  order: number
  /** Index of the commit this branch was created from, undefined if it began without one. */
  forkCommit: number | undefined
}

export interface GitGraph {
  direction: Direction
  branches: Branch[]
  commits: Commit[]
  /** false: the header row with the branch names is left out. */
  showBranches: boolean
  /** false: the commit labels are left out, tags stay. */
  showCommitLabels: boolean
}
