// ============================================================================
// ASCII renderer — what a frame costs an edge
//
// A line of an edge crosses the border of a frame at a right angle, and that
// is free. It must not run along a border, take a corner of a frame or turn
// on a border: there it cannot be told from the frame. These steps are
// priced high, so the pathfinder walks around the frame instead, as far as
// the free room allows, and a finished route is scored with the same prices.
// Crossing a border costs a little, so a route does not leave a frame and enter it
// again without need; crossing the border of a frame that holds both ends of the
// route costs more, as the route then has no reason to go out at all. So does a
// crossing back into the frame of the start, or out of the frame of the goal,
// when the frame holds only that end: the route has to cross the same border
// once more, and two crossings of one side look like a line along it.
// A finished route also pays for each second crossing of one side of a foreign
// frame, which the search cannot see step by step.
// A step along the padding line inside a frame costs a little: the line would
// hug the frame one blank away, and it takes the room beside the boxes that
// their docks beside the middle need.
// A step inside a foreign frame between two of its boxes costs more: there the
// route runs through the content of the frame, over the lines that join the
// boxes, so it goes round the frame while that way is short. A way through an
// empty part of a foreign frame stays as cheap as any crossing.
// ============================================================================

import type { AsciiSubgraph, GridCoord } from './graph-types.js'
import { gridCellNumber } from './graph-types.js'
import type { FineLines } from './fine-lines.js'
import type { BorderCell, FrameGrid, FrameRect } from './frame-grid.js'
import { usesOfPath } from './edge-occupancy.js'
import type { CellTest, StepCost } from './pathfinder.js'

/**
 * Price of one step along a border, onto a corner, or one turn on a border.
 * More than FOREIGN_CELL_COST (see edge-occupancy.ts): a frame is worse to
 * run along than the line of another edge.
 */
export const FRAME_ALONG_COST = 40

/** Price of one step along the padding line inside a frame: a detour of a few cells is cheaper. */
export const PAD_ALONG_COST = 2

/** Price of crossing a frame border at a right angle: a route that leaves a frame and enters it again is dearer than one that stays. */
export const FRAME_CROSS_COST = 4

/**
 * Price of crossing the border of a frame that holds both ends of the route,
 * or of a crossing away from the goal: leaving and entering again is dearer
 * than staying.
 */
export const FRAME_NEEDLESS_CROSS_COST = 16

/**
 * Price of one step along the padding line inside a frame that holds neither
 * end of the route. A line that hugs a foreign frame from inside has dipped
 * into it and will leave by the side it entered, which cannot be told from a
 * line along that side. It is dearer than running over the lines of a
 * neighbour, so a loop that fills the gap beside its box does not push the
 * lines of other edges into the frame next to it.
 */
export const FOREIGN_PAD_ALONG_COST = 12

/**
 * Price of a finished route's second crossing of the same side of a foreign
 * frame (one that holds neither end). Two crossings of one side look like a
 * line along it, so it costs as much as a step along a border. Only the
 * finished route pays it: the search sees single steps and not the earlier
 * crossings, so `troubledByFrames` makes the search try other docks.
 */
export const FOREIGN_SIDE_RECROSS_COST = FRAME_ALONG_COST

/**
 * Price of one step inside a foreign frame (one that holds neither end) into a
 * cell between two of its boxes. A route there runs over the lines between
 * the boxes. The price adds up over every such step, so a route that cuts
 * through the frame's content loses to a detour round the frame, while a
 * straight crossing through an empty part of the frame stays as cheap as before.
 */
export const FOREIGN_CONTENT_COST = 1

const sign = (n: number) => Math.sign(n)

/** The frames inside which all given cells lie; with `border`, a cell on the border counts as inside. */
function framesHolding(frames: FrameGrid, cells: GridCoord[], border = false): Set<AsciiSubgraph> {
  if (cells.length === 0) return new Set()
  const inset = border ? 0 : 1
  const holds = (rect: FrameRect, c: GridCoord) =>
    c.x >= rect.x0 + inset && c.x <= rect.x1 - inset && c.y >= rect.y0 + inset && c.y <= rect.y1 - inset
  return new Set(frames.allRects().filter(rect => cells.every(c => holds(rect, c))).map(rect => rect.frame))
}

/**
 * Where the ends of a route lie: the frames that hold both ends, those that
 * hold the start and those that hold the goal. For the last two an end on the
 * border of a frame (an edge that ends at the frame) counts as held by it.
 */
interface EndFrames {
  common: Set<AsciiSubgraph>
  start: Set<AsciiSubgraph>
  goal: Set<AsciiSubgraph>
}

/** Whether the frame holds neither end of the route. */
function isForeign(ends: EndFrames, frame: AsciiSubgraph): boolean {
  return !ends.start.has(frame) && !ends.goal.has(frame)
}

/**
 * Whether the cell lies inside a foreign frame between two of its boxes
 * (`content`): with a box on both sides, above and below or left and right.
 * There the lines between the boxes run.
 */
function betweenForeignContent(frames: FrameGrid, ends: EndFrames, content: CellTest, cell: GridCoord): boolean {
  if (!frames.anyRect(rect => isForeign(ends, rect.frame) && frames.isInside(rect.frame, cell))) return false
  return betweenBoxes(content, cell)
}

/** Whether the cell has a box on both sides of it, above and below or left and right. */
function betweenBoxes(content: CellTest, cell: GridCoord): boolean {
  const { x, y } = cell
  return (content({ x, y: y - 1 }) && content({ x, y: y + 1 })) || (content({ x: x - 1, y }) && content({ x: x + 1, y }))
}

function endFrames(frames: FrameGrid, starts: GridCoord[], goals: GridCoord[]): EndFrames {
  return {
    common: framesHolding(frames, [...starts, ...goals]),
    start: framesHolding(frames, starts, true),
    goal: framesHolding(frames, goals, true),
  }
}

/** Never a box: for callers that do not price the content of foreign frames. */
const NO_CONTENT: CellTest = () => false

/**
 * The extra cost of the steps along and on the frame borders, and between the
 * boxes (`content`) inside foreign frames; undefined for a grid without
 * frames. `starts` and `goals` are the end cells of the search: a frame that
 * holds them all is dear to cross, and so is a crossing away from the goals.
 */
export function frameStepCost(
  frames: FrameGrid, starts: GridCoord[] = [], goals: GridCoord[] = [], content: CellTest = NO_CONTENT,
): StepCost | undefined {
  if (frames.isEmpty()) return undefined
  const ends = endFrames(frames, starts, goals)
  // Kept per cell: the cost lives for one search, in which the content does not change
  const foreignContentAt = remembered((cell: GridCoord) => betweenForeignContent(frames, ends, content, cell))
  return (current, next, previous) => {
    // Off every border and padding line, with no border under the step's start, every part
    // of stepParts but foreignContent is false: the same price as priceOf, without the parts object
    if (frames.borderCells(next).length === 0 && frames.padCells(next).length === 0 && frames.borderCells(current).length === 0) {
      return foreignContentAt(next) ? FOREIGN_CONTENT_COST : 0
    }
    return priceOf(stepParts(frames, ends, foreignContentAt, current, next, previous))
  }
}

/** What makes a step cost something, each part on its own. */
interface StepParts {
  /** Along a border or onto a corner. */
  along: boolean
  /** Across a border at a right angle. */
  cross: boolean
  /** Across the border of a frame that holds both ends of the route, or across a border away from the goal. */
  needless: boolean
  /** Along the padding line inside a frame. */
  pad: boolean
  /** Along the padding line inside a frame that holds neither end of the route. */
  foreignPad: boolean
  /** A turn on a border. */
  turn: boolean
  /** Inside a frame that holds neither end of the route, between two of its boxes. */
  foreignContent: boolean
}

/** The price of a step. A part that can cost off the frame lines must also go into the shortcut in frameStepCost. */
function priceOf(parts: StepParts): number {
  let cost = 0
  if (parts.along) cost += FRAME_ALONG_COST
  else if (parts.needless) cost += FRAME_NEEDLESS_CROSS_COST
  else if (parts.cross) cost += FRAME_CROSS_COST
  if (parts.foreignPad) cost += FOREIGN_PAD_ALONG_COST
  else if (parts.pad) cost += PAD_ALONG_COST
  if (parts.turn) cost += FRAME_ALONG_COST
  if (parts.foreignContent) cost += FOREIGN_CONTENT_COST
  return cost
}

/**
 * Whether crossing onto the border cell from `current` leads away from the
 * goal, for a frame that holds one end only: back into the frame of the start,
 * or out of the frame of the goal. The route then crosses that side again.
 */
function awayFromGoal(frames: FrameGrid, ends: EndFrames, cell: BorderCell, current: GridCoord): boolean {
  const holdsStart = ends.start.has(cell.frame)
  if (holdsStart === ends.goal.has(cell.frame)) return false
  const entering = !frames.isInside(cell.frame, current)
  return entering === holdsStart
}

/** Whether the step runs along one of the border cells: along a side or onto a corner. */
function runsAlong(cells: BorderCell[], horizontalStep: boolean): boolean {
  for (const cell of cells) if (cell.kind === 'corner' || (cell.kind === 'horizontal') === horizontalStep) return true
  return false
}

/** Whether the step runs along the border cell of a foreign frame. */
function runsAlongForeign(ends: EndFrames, cells: BorderCell[], horizontalStep: boolean): boolean {
  for (const cell of cells) {
    if (isForeign(ends, cell.frame) && (cell.kind === 'corner' || (cell.kind === 'horizontal') === horizontalStep)) return true
  }
  return false
}

/** The test with its answers kept by cell: a search steps into the same cell from up to four sides. */
function remembered(test: CellTest): CellTest {
  const answers = new Map<number, boolean>()
  return cell => {
    const key = gridCellNumber(cell)
    let answer = answers.get(key)
    if (answer === undefined) {
      answer = test(cell)
      answers.set(key, answer)
    }
    return answer
  }
}

function stepParts(
  frames: FrameGrid, ends: EndFrames, foreignContentAt: CellTest, current: GridCoord, next: GridCoord, previous: GridCoord | null,
): StepParts {
  const horizontalStep = next.y === current.y
  const border = frames.borderCells(next)
  const pads = frames.padCells(next)
  const along = runsAlong(border, horizontalStep)
  const crossing = border.length > 0 && !along
  const turns = previous !== null
    && (sign(next.x - current.x) !== sign(current.x - previous.x) || sign(next.y - current.y) !== sign(current.y - previous.y))
  return {
    along,
    cross: crossing,
    needless: crossing && border.some(cell => ends.common.has(cell.frame) || awayFromGoal(frames, ends, cell, current)),
    pad: runsAlong(pads, horizontalStep),
    foreignPad: runsAlongForeign(ends, pads, horizontalStep),
    turn: turns && frames.borderCells(current).length > 0,
    foreignContent: foreignContentAt(next),
  }
}

/** The ends of a finished path, and its cells off the fine lines (waypoints allowed). */
function mainCells(frames: FrameGrid, path: GridCoord[], fine: FineLines): { ends: EndFrames; cells: GridCoord[] } {
  return {
    ends: endFrames(frames, [path[0]!], [path[path.length - 1]!]),
    cells: usesOfPath(path).map(use => use.cell).filter(cell => !fine.isOnFineLine(cell)),
  }
}

/** The parts of the steps of a finished path (main cells of `fine`, waypoints allowed). */
function pathParts(frames: FrameGrid, path: GridCoord[], fine: FineLines, content: CellTest = NO_CONTENT): StepParts[] {
  const { ends, cells } = mainCells(frames, path, fine)
  const parts: StepParts[] = []
  for (let i = 1; i < cells.length; i++) {
    parts.push(stepParts(frames, ends, cell => betweenForeignContent(frames, ends, content, cell), cells[i - 1]!, cells[i]!, i > 1 ? cells[i - 2]! : null))
  }
  return parts
}

/** The price of a finished path: the sum of the prices of its steps. */
export function framePenalty(frames: FrameGrid, path: GridCoord[], fine: FineLines, content: CellTest = NO_CONTENT): number {
  if (frames.isEmpty()) return 0
  const steps = pathParts(frames, path, fine, content).reduce((sum, parts) => sum + priceOf(parts), 0)
  return steps + FOREIGN_SIDE_RECROSS_COST * sideRecrossings(frames, path, fine)
}

/**
 * How often the path crosses a side of a foreign frame (one that holds
 * neither end) it has crossed before: in by one side and out by the same
 * one. Two crossings of one side look like a line along it. The frames of
 * the ends are priced by the needless crossings already, so they count only
 * when foreignOnly is false.
 */
function sideRecrossings(frames: FrameGrid, path: GridCoord[], fine: FineLines, foreignOnly = true): number {
  const { ends, cells } = mainCells(frames, path, fine)
  // Per frame, the sides crossed so far: `x${column}` for a vertical side, `y${row}` for a horizontal one.
  const seen = new Map<AsciiSubgraph, Set<string>>()
  let again = 0
  for (let i = 1; i < cells.length; i++) {
    const next = cells[i]!
    const horizontalStep = next.y === cells[i - 1]!.y
    for (const cell of frames.borderCells(next)) {
      if (cell.kind === 'corner' || (cell.kind === 'horizontal') === horizontalStep) continue
      if (foreignOnly && !isForeign(ends, cell.frame)) continue
      const side = cell.kind === 'vertical' ? `x${next.x}` : `y${next.y}`
      const sides = seen.get(cell.frame) ?? new Set<string>()
      if (sides.has(side)) again++
      sides.add(side)
      seen.set(cell.frame, sides)
    }
  }
  return again
}

/**
 * Whether the path looks like a line on a frame border: a step runs along a border, onto a
 * corner or turns on a border, or the path crosses one side of any frame, also of one that
 * holds an end, twice (out and in again).
 */
export function runsAlongFrame(frames: FrameGrid, path: GridCoord[], fine: FineLines): boolean {
  if (frames.isEmpty()) return false
  return pathParts(frames, path, fine).some(parts => parts.along || parts.turn)
    || sideRecrossings(frames, path, fine, false) > 0
}

/**
 * Whether the path is worth a better one: it runs on a frame, hugs it from
 * inside, turns on it, or leaves a frame that holds both of its ends (and so
 * enters it again).
 */
export function troubledByFrames(frames: FrameGrid, path: GridCoord[], fine: FineLines): boolean {
  if (frames.isEmpty()) return false
  return pathParts(frames, path, fine).some(parts => parts.along || parts.pad || parts.turn || parts.needless)
    || sideRecrossings(frames, path, fine) > 0
}
