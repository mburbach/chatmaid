// ============================================================================
// ASCII renderer — A* pathfinding for edge routing
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/arrow.go.
// Uses A* search with a corner-penalizing heuristic to find clean
// paths between nodes on the grid. Prefers straight lines over zigzags.
// ============================================================================

import type { GridCoord, AsciiNode } from './graph-types.js'
import { gridKey, gridCellNumber, gridCoordEquals } from './graph-types.js'
import { checkBudget } from '../../core/budget.js'
import { gridExtent } from './occupied-grid.js'
import { FineLines } from './fine-lines.js'
import { FrameGrid } from './frame-grid.js'

// ============================================================================
// Priority queue (min-heap) for A* open set
// ============================================================================

/**
 * Min-heap of cells by priority. The cells and their priorities lie in two
 * arrays, so a push makes no object. Cells of equal priority leave in the
 * order the sift steps give them, which the routes depend on.
 */
class MinHeap {
  private coords: GridCoord[] = []
  private priorities: number[] = []

  get length(): number {
    return this.coords.length
  }

  push(coord: GridCoord, priority: number): void {
    let i = this.coords.length
    this.coords.push(coord)
    this.priorities.push(priority)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (priority >= this.priorities[parent]!) break
      this.place(i, this.coords[parent]!, this.priorities[parent]!)
      i = parent
    }
    this.place(i, coord, priority)
  }

  /** The cell of the lowest priority, removed. */
  pop(): GridCoord | undefined {
    if (this.coords.length === 0) return undefined
    const top = this.coords[0]!
    const lastCoord = this.coords.pop()!
    const lastPriority = this.priorities.pop()!
    if (this.coords.length > 0) this.sinkDown(lastCoord, lastPriority)
    return top
  }

  private place(i: number, coord: GridCoord, priority: number): void {
    this.coords[i] = coord
    this.priorities[i] = priority
  }

  /** Put the cell in the hole at the top, below the cells of lower priority. */
  private sinkDown(coord: GridCoord, priority: number): void {
    const n = this.coords.length
    let i = 0
    while (true) {
      const left = 2 * i + 1
      const right = left + 1
      let smallest = -1
      let lowest = priority
      if (left < n && this.priorities[left]! < lowest) {
        smallest = left
        lowest = this.priorities[left]!
      }
      if (right < n && this.priorities[right]! < lowest) smallest = right
      if (smallest < 0) break
      this.place(i, this.coords[smallest]!, this.priorities[smallest]!)
      i = smallest
    }
    this.place(i, coord, priority)
  }
}

// ============================================================================
// A* heuristic
// ============================================================================

/**
 * Manhattan distance in main lines (see fine-lines.ts) with a +1 penalty when
 * both dx and dy are non-zero. This encourages the pathfinder to prefer
 * straight lines and minimize corners.
 */
function heuristic(a: GridCoord, b: GridCoord, fine: FineLines): number {
  const absX = fine.columns.steps(a.x, b.x)
  const absY = fine.rows.steps(a.y, b.y)
  if (absX === 0 || absY === 0) {
    return absX + absY
  }
  return absX + absY + 1
}

// ============================================================================
// A* pathfinding
// ============================================================================

/** 4-directional movement (no diagonals in grid pathfinding). */
const MOVE_DIRS: GridCoord[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
]

/**
 * Free cells around the occupied area in which a path may still run. Enough
 * to walk around a node (1 cell) and to pass a subgraph border, small enough
 * that a search for an unreachable target ends quickly.
 */
const SEARCH_MARGIN = 4

/** Free main lines beyond the outermost frame line in which a path may still run. */
const FRAME_MARGIN = 2

/** Rectangle of cells A* may visit. */
export interface SearchBounds {
  maxX: number
  maxY: number
}

/**
 * The occupied grid area and all end points, plus the margin in main lines;
 * at least two main lines beyond the frames, so a path can run around them.
 * The minimum is 0.
 */
export function searchBounds(grid: Map<string, AsciiNode>, ends: GridCoord[], fine: FineLines, frames: FrameGrid): SearchBounds {
  let maxX = Math.max(...ends.map(c => c.x))
  let maxY = Math.max(...ends.map(c => c.y))
  const occupied = gridExtent(grid)
  maxX = Math.max(maxX, occupied.x)
  maxY = Math.max(maxY, occupied.y)
  const around = frames.extent()
  return {
    maxX: Math.max(fine.columns.mainLineFrom(maxX, SEARCH_MARGIN), fine.columns.mainLineFrom(around.maxX, FRAME_MARGIN)),
    maxY: Math.max(fine.rows.mainLineFrom(maxY, SEARCH_MARGIN), fine.rows.mainLineFrom(around.maxY, FRAME_MARGIN)),
  }
}

/** Whether the cell lies inside the search bounds. */
function inBounds(bounds: SearchBounds, c: GridCoord): boolean {
  return c.x >= 0 && c.y >= 0 && c.x <= bounds.maxX && c.y <= bounds.maxY
}

/** Check if a grid cell is unoccupied and lies inside the search bounds. */
function isFreeInGrid(grid: Map<string, AsciiNode>, bounds: SearchBounds, c: GridCoord): boolean {
  return inBounds(bounds, c) && !grid.has(gridKey(c))
}

/**
 * Extra cost of a step from `current` to `next`. `previous` is the cell before
 * `current` on the best known way (null at the start). Must not be negative.
 */
export type StepCost = (current: GridCoord, next: GridCoord, previous: GridCoord | null) => number

/** The sum of several step costs; the ones that are undefined count for nothing. Undefined if none is left. */
export function combineCosts(...costs: Array<StepCost | undefined>): StepCost | undefined {
  const present = costs.filter((cost): cost is StepCost => cost !== undefined)
  if (present.length <= 1) return present[0]
  return (current, next, previous) => present.reduce((sum, cost) => sum + cost(current, next, previous), 0)
}

/** A question about a cell. */
export type CellTest = (c: GridCoord) => boolean

/** Search state of one A* run. */
interface SearchState {
  extraCost?: StepCost
  pq: MinHeap
  costSoFar: Map<number, number>
  cameFrom: Map<number, GridCoord | null>
  bounds: SearchBounds
  goals: GridCoord[]
  fine: FineLines
  blocked?: CellTest
}

/** Whether the cell is one of the goals. */
function isGoal(state: SearchState, c: GridCoord): boolean {
  for (const goal of state.goals) if (goal.x === c.x && goal.y === c.y) return true
  return false
}

/** The heuristic to the nearest goal. */
function heuristicToGoals(state: SearchState, c: GridCoord): number {
  let best = Infinity
  for (const goal of state.goals) best = Math.min(best, heuristic(c, goal, state.fine))
  return best
}

/** Reconstruct path by walking backwards through cameFrom. */
function reconstructPath(cameFrom: Map<number, GridCoord | null>, end: GridCoord): GridCoord[] {
  const path: GridCoord[] = []
  let c: GridCoord | null = end
  while (c !== null) {
    path.push(c)
    c = cameFrom.get(gridCellNumber(c)) ?? null
  }
  return path.reverse()
}

/**
 * The next cell on main lines in direction `dir`, skipping fine lines (see
 * fine-lines.ts). Null if a skipped cell is occupied: a path only crosses
 * fine lines in free space.
 */
function nextMainCell(grid: Map<string, AsciiNode>, fine: FineLines, from: GridCoord, dir: GridCoord): GridCoord | null {
  let next: GridCoord = { x: from.x + dir.x, y: from.y + dir.y }
  while (fine.isOnFineLine(next)) {
    if (grid.has(gridKey(next))) return null
    next = { x: next.x + dir.x, y: next.y + dir.y }
  }
  return next
}

/**
 * Whether a search can never reach the goal: no cell it could step from
 * (a start, or a free cell in bounds) lies before it in any direction, or the
 * goal itself is blocked, and it is no start. A search that cannot succeed need not run through
 * the whole grid to find out.
 */
function isWalledIn(grid: Map<string, AsciiNode>, state: SearchState, starts: GridCoord[], goal: GridCoord): boolean {
  if (starts.some(start => gridCoordEquals(start, goal))) return false
  if (state.blocked?.(goal)) return true
  return MOVE_DIRS.every(dir => {
    const back = { x: -dir.x, y: -dir.y }
    const before = nextMainCell(grid, state.fine, goal, back)
    if (!before) return true
    return !starts.some(start => gridCoordEquals(start, before)) && !isFreeInGrid(grid, state.bounds, before)
  })
}

/** Relax the four neighbours of `current` and queue the ones that got cheaper. */
function expandNeighbors(
  grid: Map<string, AsciiNode>,
  state: SearchState,
  current: GridCoord,
): void {
  const currentCell = gridCellNumber(current)
  const currentCost = state.costSoFar.get(currentCell)!
  const currentOnBox = grid.has(gridKey(current))
  const previous = state.cameFrom.get(currentCell) ?? null

  for (const dir of MOVE_DIRS) {
    const next = nextMainCell(grid, state.fine, current, dir)
    if (!next || state.blocked?.(next)) continue

    // Allow moving to a destination even if it's occupied (it's a node boundary)
    const nextOnBox = grid.has(gridKey(next))
    if ((nextOnBox || !inBounds(state.bounds, next)) && !isGoal(state, next)) continue
    // But only from outside: a self edge must not step along its own box from dock to dock
    if (currentOnBox && nextOnBox) continue

    const newCost = currentCost + 1 + (state.extraCost?.(current, next, previous) ?? 0)
    const nextCell = gridCellNumber(next)
    const existingCost = state.costSoFar.get(nextCell)

    if (existingCost === undefined || newCost < existingCost) {
      state.costSoFar.set(nextCell, newCost)
      state.pq.push(next, newCost + heuristicToGoals(state, next))
      state.cameFrom.set(nextCell, current)
    }
  }
}

/**
 * Find a path from `from` to `to` on the grid using A*.
 * Returns the path as an array of GridCoords, or null if no path exists.
 * Both ends may be lists: the search starts at every start and ends at the
 * cheapest goal, so one run compares all docks of two nodes.
 * The search stays inside the occupied area plus a margin, so it always ends.
 * `extraCost` adds a price to single steps; it never blocks a cell. The
 * search reaches beyond the `frames` of subgraphs (see frame-grid.ts).
 * `blocked` cells are never entered, whatever they cost.
 * Fine lines are crossed in one step with the cells beside them, so the
 * path holds main cells only (see fine-lines.ts).
 * With `maxExpansions` the search gives up (null) after that many cells taken
 * from the queue, so a search that only tries for a better route has a price cap.
 */
export function getPath(
  grid: Map<string, AsciiNode>,
  from: GridCoord | GridCoord[],
  to: GridCoord | GridCoord[],
  extraCost?: StepCost,
  fine: FineLines = new FineLines(),
  frames: FrameGrid = FrameGrid.EMPTY,
  blocked?: CellTest,
  maxExpansions = Infinity,
): GridCoord[] | null {
  const starts = Array.isArray(from) ? from : [from]
  const goals = Array.isArray(to) ? to : [to]
  if (starts.length === 0 || goals.length === 0) return null
  const state: SearchState = {
    extraCost,
    pq: new MinHeap(),
    costSoFar: new Map<number, number>(),
    cameFrom: new Map<number, GridCoord | null>(),
    bounds: searchBounds(grid, [...starts, ...goals], fine, frames),
    goals,
    fine,
    blocked,
  }
  for (const start of starts) {
    state.pq.push(start, 0)
    state.costSoFar.set(gridCellNumber(start), 0)
    state.cameFrom.set(gridCellNumber(start), null)
  }

  if (goals.every(goal => isWalledIn(grid, state, starts, goal))) return null

  let expansions = 0
  while (state.pq.length > 0) {
    checkBudget()
    if (++expansions > maxExpansions) return null
    const current = state.pq.pop()!
    if (isGoal(state, current)) return reconstructPath(state.cameFrom, current)
    expandNeighbors(grid, state, current)
  }

  return null // No path found
}

/**
 * Simplify a path by removing intermediate waypoints on straight segments.
 * E.g., [(0,0), (1,0), (2,0), (2,1)] becomes [(0,0), (2,0), (2,1)].
 * This reduces the number of line-drawing operations.
 */
export function mergePath(path: GridCoord[]): GridCoord[] {
  if (path.length <= 2) return path

  const toRemove = new Set<number>()
  let step0 = path[0]!
  let step1 = path[1]!

  for (let idx = 2; idx < path.length; idx++) {
    const step2 = path[idx]!
    // Only the direction counts: a step over fine lines is longer than one cell
    const prevDx = Math.sign(step1.x - step0.x)
    const prevDy = Math.sign(step1.y - step0.y)
    const dx = Math.sign(step2.x - step1.x)
    const dy = Math.sign(step2.y - step1.y)

    // Same direction: the middle point step1 (at idx - 1) is redundant
    if (prevDx === dx && prevDy === dy) toRemove.add(idx - 1)

    step0 = step1
    step1 = step2
  }

  return path.filter((_, i) => !toRemove.has(i))
}
