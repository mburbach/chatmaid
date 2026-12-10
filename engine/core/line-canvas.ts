// ============================================================================
// Line canvas
//
// Characters and their roles, plus what drawing connected lines needs on top:
// collecting the characters of one group (e.g. a relationship) and joining
// its lines with those of earlier groups, and finding free room for labels.
// ============================================================================

import type { Canvas, RoleCanvas } from './types.js'
import type { Picture, Role } from './picture.js'
import { mkCanvas, mkRoleCanvas, canvasToPicture, increaseSize, increaseRoleCanvasSize, setRole, joinLines } from './canvas.js'

const joinable = (r: Role | null | undefined) => r === 'line' || r === 'corner' || r === 'junction'

export class LineCanvas {
  private readonly chars: Canvas
  private readonly roles: RoleCanvas
  private pending: Map<string, [number, number, string, Role]> | null = null

  constructor(width: number, height: number) {
    this.chars = mkCanvas(width - 1, height - 1)
    this.roles = mkRoleCanvas(width - 1, height - 1)
  }

  /** Character at (x, y), undefined outside the canvas. */
  at(x: number, y: number): string | undefined {
    return this.chars[x]?.[y]
  }

  get height(): number {
    return this.chars[0]?.length ?? 0
  }

  /** Set a character and its role. Outside the canvas nothing happens. */
  set(x: number, y: number, ch: string, role: Role): void {
    if (this.pending) {
      this.pending.set(`${x},${y}`, [x, y, ch, role])
      return
    }
    if (x >= 0 && x < this.chars.length && y >= 0 && y < (this.chars[0]?.length ?? 0)) {
      this.chars[x]![y] = ch
      setRole(this.roles, x, y, role)
    }
  }

  /**
   * Start collecting the characters of one group (e.g. a relationship). Until the next
   * flush, set() only collects; a later character at the same spot wins.
   */
  startGroup(): void {
    this.flush()
    this.pending = new Map()
  }

  /**
   * Write the collected characters. Where a line meets a line of an earlier
   * group, both are joined (│ and └ give ├) instead of overwritten.
   */
  flush(): void {
    const drawn = this.pending
    this.pending = null
    if (!drawn) return
    for (const [x, y, ch, role] of drawn.values()) {
      const old = this.at(x, y)
      if (old !== undefined && joinable(role) && joinable(this.roles[x]?.[y])) {
        const joined = joinLines(old, ch)
        if (joined) {
          this.set(x, y, joined, joined === ch ? role : 'junction')
          continue
        }
      }
      this.set(x, y, ch, role)
    }
  }

  /**
   * Grow the canvas to at least width columns and height rows. Both are sizes, not
   * last indices: the last column is width - 1, as in the constructor.
   */
  grow(width: number, height: number): void {
    // Copying the whole picture is only worth it when it really gets larger.
    if (width <= this.chars.length && height <= this.height) return
    increaseSize(this.chars, width, height)
    increaseRoleCanvasSize(this.roles, width, height)
  }

  /**
   * Is the block of width x height at (x0, y0) free, with `pad` free columns
   * left and right of it, and is every column in `extra` free in its rows?
   * Spots outside the canvas count as free.
   */
  areaFree(x0: number, y0: number, width: number, height: number, pad: number, extra: number[] = []): boolean {
    for (let y = y0; y < y0 + height; y++) {
      for (let x = x0 - pad; x < x0 + width + pad; x++) {
        const ch = this.at(x, y)
        if (ch !== undefined && ch !== ' ') return false
      }
      for (const x of extra) {
        const ch = this.at(x, y)
        if (ch !== undefined && ch !== ' ') return false
      }
    }
    return true
  }

  /** Write text lines from (x0, y0) on, growing the canvas as needed. */
  writeLines(x0: number, y0: number, lines: string[]): void {
    lines.forEach((line, i) => {
      const y = y0 + i
      if (y < 0) return
      if (line.length > 0) this.grow(x0 + line.length, y + 1)
      for (let k = 0; k < line.length; k++) {
        const x = x0 + k
        if (x < 0) continue
        this.set(x, y, line[k]!, 'text')
      }
    })
  }

  toPicture(): Picture {
    return canvasToPicture(this.chars, this.roles)
  }
}
