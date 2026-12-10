// ============================================================================
// ASCII renderer — Mindmap
//
// Renders Mermaid mindmap diagrams: the root as a box in the middle, its
// branches to the right and to the left, each subtree laid out horizontally
// with the parent in the middle of its children. Each main branch gets a
// color slot (role block-<n>).
// ============================================================================

import type { RenderConfig, DiagramType } from '../../core/types.js'
import type { Picture } from '../../core/picture.js'
import { contentLines, parseMindmap } from './parser.js'
import { charsetFor } from './charset.js'
import { layoutMindmap } from './layout.js'
import { drawMindmap } from './draw.js'

function renderMindmap(text: string, config: RenderConfig): Picture {
  const mindmap = parseMindmap(contentLines(text), message => config.onWarning?.(message))
  if (mindmap.root === undefined) return []
  return drawMindmap(layoutMindmap(mindmap, charsetFor(config)))
}

export const mindmapType = {
  kind: 'mindmap',
  name: 'Mindmap',
  header: /^mindmap\b/i,
  render: renderMindmap,
} as const satisfies DiagramType
