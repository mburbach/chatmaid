// ============================================================================
// ASCII renderer — GitGraph
//
// Renders Mermaid gitGraph diagrams like `git log --graph` read from top to
// bottom: one lane per branch, one row per commit, the labels right of the
// lanes. The direction in the header (LR, TB) does not change that; BT draws
// the oldest commit at the bottom. Each branch gets a color slot (role
// block-<n>).
// ============================================================================

import type { RenderConfig, DiagramType } from '../../core/types.js'
import type { Picture } from '../../core/picture.js'
import { sourceLines } from '../../core/source-lines.js'
import { parseGitGraph } from './parser.js'
import { readGitGraphConfig } from './config.js'
import { charsetFor } from './charset.js'
import { layoutGitGraph } from './layout.js'
import { drawGitGraph } from './draw.js'

function renderGitGraph(text: string, config: RenderConfig): Picture {
  const warn = (message: string) => config.onWarning?.(message)
  const graph = parseGitGraph(sourceLines(text), warn, readGitGraphConfig(config.diagramConfig, warn))
  if (graph.commits.length === 0) return []
  return drawGitGraph(graph, layoutGitGraph(graph), charsetFor(config))
}

export const gitGraphType = {
  kind: 'gitgraph',
  name: 'gitGraph',
  header: /^gitGraph\b/i,
  render: renderGitGraph,
} as const satisfies DiagramType
