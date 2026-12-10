// ============================================================================
// GitGraph drawing
//
// The lanes are drawn first, then the links of forks and merges over them,
// the commit symbols over those, and the labels right of all lanes.
// ============================================================================

import type { Picture } from '../../core/picture.js'
import type { Charset } from './charset.js'
import type { GitGraph } from './types.js'
import type { GraphLayout } from './layout.js'
import { labelText } from './layout.js'
import { branchRole, LABEL_ROLE, TAG_ROLE } from './roles.js'
import { createContext, putText, type DrawContext } from './draw-context.js'
import { drawLink } from './draw-link.js'

export function drawGitGraph(graph: GitGraph, layout: GraphLayout, charset: Charset): Picture {
  const ctx = createContext(charset, layout.width, layout.height, graph.direction === 'up')
  if (graph.showBranches) drawHeaders(ctx, graph, layout)
  drawLanes(ctx, graph, layout)
  layout.rows.forEach((row, index) => {
    if (row.kind === 'fork') drawFork(ctx, layout, index)
    else drawMergeLink(ctx, graph, layout, index)
  })
  layout.rows.forEach((row, index) => {
    if (row.kind === 'commit') drawCommit(ctx, graph, layout, index)
  })
  return ctx.canvas.toPicture()
}

function drawHeaders(ctx: DrawContext, graph: GitGraph, layout: GraphLayout): void {
  graph.branches.forEach((branch, index) => {
    putText(ctx, layout.lanes.x[index]!, layout.headerY, branch.name, branchRole(index))
  })
}

function drawLanes(ctx: DrawContext, graph: GitGraph, layout: GraphLayout): void {
  graph.branches.forEach((_, branch) => {
    const span = layout.spans[branch]
    if (!span) return
    for (let row = span.start; row <= span.end; row++) {
      putText(ctx, layout.lanes.x[branch]!, layout.rowY[row]!, ctx.charset.vLine, branchRole(branch))
    }
  })
}

/** Does the lane go on below row `index` of the history? */
function goesOn(layout: GraphLayout, branch: number, index: number): boolean {
  return layout.spans[branch]!.end > index
}

/** The fork row: the new lanes leave the lane of the commit above. */
function drawFork(ctx: DrawContext, layout: GraphLayout, index: number): void {
  const row = layout.rows[index]!
  if (row.kind !== 'fork') return
  const anchor = { x: layout.lanes.x[row.parent]!, above: true, below: goesOn(layout, row.parent, index), role: branchRole(row.parent) }
  const others = row.branches.map(branch => ({
    x: layout.lanes.x[branch]!,
    above: false,
    below: true,
    role: branchRole(branch),
  }))
  drawLink(ctx, layout.rowY[index]!, anchor, others)
}

/** The merge row: the merged lane joins the commit and goes on below if it has more. */
function drawMergeLink(ctx: DrawContext, graph: GitGraph, layout: GraphLayout, index: number): void {
  const row = layout.rows[index]!
  if (row.kind !== 'commit') return
  const commit = graph.commits[row.commit]!
  if (commit.mergedFrom === undefined) return
  const anchor = { x: layout.lanes.x[commit.branch]!, above: true, below: goesOn(layout, commit.branch, index), role: branchRole(commit.branch) }
  const merged = {
    x: layout.lanes.x[commit.mergedFrom]!,
    above: true,
    below: goesOn(layout, commit.mergedFrom, index),
    role: branchRole(commit.mergedFrom),
  }
  drawLink(ctx, layout.rowY[index]!, anchor, [merged])
}

/** The symbol on the lane of the commit, its label and tag right of the lanes. */
function drawCommit(ctx: DrawContext, graph: GitGraph, layout: GraphLayout, index: number): void {
  const row = layout.rows[index]!
  if (row.kind !== 'commit') return
  const commit = graph.commits[row.commit]!
  const y = layout.rowY[index]!
  putText(ctx, layout.lanes.x[commit.branch]!, y, ctx.charset.symbols[commit.kind], branchRole(commit.branch))
  const { label, tag } = labelText(graph, row.commit)
  putText(ctx, layout.lanes.labelX, y, label, LABEL_ROLE)
  putText(ctx, layout.lanes.labelX + label.length, y, tag, TAG_ROLE)
}
