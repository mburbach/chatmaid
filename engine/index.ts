// ============================================================================
// The engine's public API: draws Mermaid diagrams as ASCII or Unicode
// box-drawing art. No dependencies, pure TypeScript.
//
// The kinds of diagram it draws are listed in registry.ts.
//
// Usage:
//   import { renderMermaid } from '../engine/index.js'
//   const picture = renderMermaid('graph LR\n  A --> B')
// ============================================================================

import type { RenderConfig } from './core/types.js'
import type { Picture } from './core/picture.js'
import type { DiagramConfig } from './core/directives.js'
import { asLimitError, startBudget, checkPictureSize, RenderLimitError } from './core/budget.js'
import { detectDiagram, SUPPORTED_NAMES } from './registry.js'

export { asLimitError, RenderLimitError, startBudget }
export { readDiagramConfig, type DiagramConfig } from './core/directives.js'
export type { Picture, Role, Segment } from './core/picture.js'
export { DIAGRAMS, detectDiagram, SUPPORTED_NAMES, type Diagram, type DiagramKind } from './registry.js'

export interface RenderOptions {
  /** true = ASCII chars (+,-,|,>), false = Unicode box-drawing (┌,─,│,►). Default: false */
  useAscii?: boolean
  /** Called with a readable message when something could not be drawn properly. */
  onWarning?: (message: string) => void
  /** Settings of the diagram, see readDiagramConfig. */
  config?: DiagramConfig
}

/**
 * Draws Mermaid text as a picture: rows of segments, each with the role of its
 * characters (see core/picture.ts). The kind of diagram comes
 * from the header line (see registry.ts).
 *
 * @throws if no kind of diagram matches the header line
 *
 * @example
 * ```ts
 * renderMermaid('graph LR\n  A --> B --> C', { useAscii: true })
 * // The text of the rows joined:
 * // +---+     +---+     +---+
 * // |   |     |   |     |   |
 * // | A |---->| B |---->| C |
 * // |   |     |   |     |   |
 * // +---+     +---+     +---+
 * ```
 */
export function renderMermaid(text: string, options: RenderOptions = {}): Picture {
  const diagram = detectDiagram(text.trim())
  if (!diagram) throw new Error(`Unsupported diagram type. Supported: ${SUPPORTED_NAMES}.`)

  const config: RenderConfig = { useAscii: options.useAscii ?? false, onWarning: options.onWarning, diagramConfig: options.config }

  const endBudget = startBudget()
  try {
    const picture = diagram.render(text, config)
    checkPictureSize(Math.max(0, ...picture.map(rowWidth)), picture.length)
    return picture
  } catch (err) {
    throw asLimitError(err)
  } finally {
    endBudget()
  }
}

/** The number of characters in one row of a picture. */
function rowWidth(row: Picture[number]): number {
  return row.reduce((sum, segment) => sum + [...segment.text].length, 0)
}
