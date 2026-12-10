// ============================================================================
// ASCII renderer — requests for column widths and row heights
//
// Columns and rows are global: every box on a column is as wide as the column.
// So the phases of the layout do not write the sizes themselves. They announce
// what they need as requests (a kind says who asks), and only `settle` writes
// the widths and heights into the graph. A request never shrinks a line: the
// size of a line is the largest request for it.
// A phase whose next decision depends on the room the earlier requests will
// give reads it through `width`, `height` or `view`, which already count the
// requests that are not settled yet.
// A line can also be fixed (the lines of subgraph frames, see frame-grid.ts):
// it keeps the size it was fixed to, and every other request for it is ignored.
// ============================================================================

import type { AsciiGraph } from './graph-types.js'

/** The axis a size belongs to: x for column widths, y for row heights. */
export type SizeAxis = 'x' | 'y'

/**
 * Who asks for room: a node box (`box`), the lane of an edge that skips ranks
 * (`slot`), the line of an edge path (`path`), a label (`label`), a lane for
 * the docks beside the middle of a side (`dock-lane`), a label on such a line
 * (`side-label`), the room of a note beside a state (`note`), or the padding line inside a frame (`pad`).
 * Only for the reader: the size does not depend on the kind.
 */
export type SizeKind = 'box' | 'slot' | 'path' | 'label' | 'dock-lane' | 'side-label' | 'note' | 'pad'

export class SizeRequests {
  private readonly pending: Record<SizeAxis, Map<number, number>> = { x: new Map(), y: new Map() }
  private readonly fixed: Record<SizeAxis, Map<number, number>> = { x: new Map(), y: new Map() }
  private cachedView: AsciiGraph | undefined

  private readonly graph: AsciiGraph

  constructor(graph: AsciiGraph) {
    this.graph = graph
  }

  /** Give the line `index` of the axis exactly `size` characters; requests for it are ignored from now on. */
  fix(axis: SizeAxis, index: number, size: number): void {
    this.cachedView = undefined
    this.fixed[axis].set(index, size)
    this.pending[axis].set(index, size)
  }

  /** Ask for the line `index` of the axis to be at least `size` characters. A fixed line keeps its size. */
  request(axis: SizeAxis, index: number, size: number, kind: SizeKind): void {
    if (this.fixed[axis].has(index)) return
    this.cachedView = undefined
    this.pending[axis].set(index, Math.max(this.pending[axis].get(index) ?? 0, size))
  }

  /** Ask for the room only if nobody has asked for the line yet, not even for no room at all. */
  requestIfUnsized(axis: SizeAxis, index: number, size: number, kind: SizeKind): void {
    if (this.sizeOf(axis, index) === undefined) this.request(axis, index, size, kind)
  }

  /** The size the line will have with the requests so far, or undefined if there is none for it. */
  sizeOf(axis: SizeAxis, index: number): number | undefined {
    const settled = axis === 'x' ? this.graph.columnWidth.get(index) : this.graph.rowHeight.get(index)
    const asked = this.pending[axis].get(index)
    return settled === undefined || asked === undefined ? settled ?? asked : Math.max(settled, asked)
  }

  /** The width column `x` will have with the requests so far. */
  width(x: number): number {
    return this.sizeOf('x', x) ?? 0
  }

  /** The height row `y` will have with the requests so far. */
  height(y: number): number {
    return this.sizeOf('y', y) ?? 0
  }

  /** The size the line will have along `axis` with the requests so far. */
  size(axis: SizeAxis, line: number): number {
    return this.sizeOf(axis, line) ?? 0
  }

  /** A copy of the graph that has the sizes with the requests so far, for what measures the drawing. Kept until the next request or settle. */
  view(): AsciiGraph {
    if (this.cachedView === undefined) {
      this.cachedView = { ...this.graph, columnWidth: this.merged('x'), rowHeight: this.merged('y') }
    }
    return this.cachedView
  }

  /** Write the sizes of all requests into the graph, the only place that does. */
  settle(): void {
    for (const axis of ['x', 'y'] as const) {
      const sizes = axis === 'x' ? this.graph.columnWidth : this.graph.rowHeight
      for (const [index, size] of this.pending[axis]) sizes.set(index, Math.max(sizes.get(index) ?? 0, size))
      this.pending[axis].clear()
    }
    this.cachedView = undefined
  }

  private merged(axis: SizeAxis): Map<number, number> {
    const sizes = new Map(axis === 'x' ? this.graph.columnWidth : this.graph.rowHeight)
    for (const index of this.pending[axis].keys()) sizes.set(index, this.sizeOf(axis, index)!)
    return sizes
  }
}
