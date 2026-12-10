// ============================================================================
// Shared types — what every kind of diagram and the canvas have in common
//
// The 2D text canvas, the role canvas, the render configuration and the
// DiagramType that each kind of diagram exports. Types that belong to
// one kind of diagram live in that kind's folder.
// ============================================================================

import type { Picture, Role } from './picture.js'
import type { DiagramConfig } from './directives.js'

/** Character-level coordinate on the 2D text canvas. */
export interface DrawingCoord {
  x: number
  y: number
}

/**
 * 2D text canvas — column-major (canvas[x][y]).
 * Each cell holds a single character (or space).
 */
export type Canvas = string[][]

/**
 * Role canvas — parallel to Canvas, tracks the role of each character.
 * Same column-major structure: roleCanvas[x][y] gives the role at (x, y).
 * null means the character has no role (whitespace).
 */
export type RoleCanvas = (Role | null)[][]

/** What every kind of diagram gets told about the rendering. */
export interface RenderConfig {
  /** true = ASCII chars (+,-,|), false = Unicode box-drawing (┌,─,│). Default: false */
  useAscii: boolean
  /** Called with a readable message when something could not be drawn properly. */
  onWarning?: (message: string) => void
  /** Settings from init directives and frontmatter (see directives.ts); each kind reads its own section. */
  diagramConfig?: DiagramConfig
}

/**
 * One kind of diagram the engine draws. Each kind of diagram exports
 * one, engine/registry.ts lists them all.
 */
export interface DiagramType {
  kind: string
  /** The header keyword for messages, e.g. "erDiagram". */
  name: string
  /** Matches the trimmed first line of a diagram of this kind. */
  header: RegExp
  render(text: string, config: RenderConfig): Picture
}
