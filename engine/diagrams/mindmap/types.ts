// ============================================================================
// Mindmap types
//
// What the parser produces: one tree of nodes. A node has the text to show,
// the shape the author gave it and its children in the order of the source.
// ============================================================================

/** The shape of a node as written: `[x]`, `(x)`, `((x))`, `))x((`, `)x(`, `{{x}}` or none. */
export type Shape = 'plain' | 'square' | 'round' | 'circle' | 'bang' | 'cloud' | 'hexagon'

export interface MindNode {
  /** Plain text on one line, without id, shape marks or Markdown. */
  text: string
  shape: Shape
  children: MindNode[]
}

export interface Mindmap {
  /** Undefined for a mindmap without any node. */
  root: MindNode | undefined
}
