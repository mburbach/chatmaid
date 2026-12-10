// ============================================================================
// GitGraph layout
//
// A header row with the branch names (left out when showBranches is off),
// then one row per history row. The history runs down from the header; in an
// `up` graph it runs up to a header at the bottom.
// ============================================================================

import type { GitGraph } from './types.js'
import { placeLanes, type Lanes } from './lanes.js'
import { buildRows, laneSpans, type Row, type Span } from './rows.js'

/** Cells right of the longest label. */
const RIGHT_MARGIN = 2

export interface GraphLayout {
  width: number
  height: number
  lanes: Lanes
  rows: Row[]
  /** The y of each row, by row index. */
  rowY: number[]
  headerY: number
  spans: (Span | undefined)[]
}

/** The width of the label of a commit with its tag, as drawn. */
export function labelText(graph: GitGraph, commit: number): { label: string; tag: string } {
  const { label, tag } = graph.commits[commit]!
  const shown = graph.showCommitLabels ? label : ''
  const gap = shown === '' ? '' : '  '
  return { label: shown, tag: tag === undefined ? '' : `${gap}[${tag}]` }
}

function labelWidth(graph: GitGraph): number {
  const widths = graph.commits.map((_, index) => {
    const { label, tag } = labelText(graph, index)
    return label.length + tag.length
  })
  return Math.max(0, ...widths)
}

export function layoutGitGraph(graph: GitGraph): GraphLayout {
  const lanes = placeLanes(graph.branches, branch => (graph.showBranches ? branch.name.length : 1))
  const rows = buildRows(graph)
  const headerRows = graph.showBranches ? 1 : 0
  const height = rows.length + headerRows
  const up = graph.direction === 'up'
  return {
    width: lanes.labelX + labelWidth(graph) + RIGHT_MARGIN,
    height,
    lanes,
    rows,
    rowY: rows.map((_, index) => (up ? height - 1 - headerRows - index : index + headerRows)),
    headerY: up ? height - 1 : 0,
    spans: laneSpans(graph, rows),
  }
}
