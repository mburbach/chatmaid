// ============================================================================
// Limits of one drawing: a time budget and a maximum size of the picture.
//
// Drawing runs synchronously inside the process of Claude Code, so it can
// neither be moved to a worker nor be cancelled from outside. The expensive
// loops therefore ask checkBudget() themselves and the drawing stops with a
// RenderLimitError instead of hanging. State is module wide: drawing is
// synchronous and runs on one thread.
// ============================================================================

/** The longest time one diagram may take to draw, in milliseconds. */
export const MAX_RENDER_MS = 5000
/** The widest and the highest picture that is drawn. */
export const MAX_PICTURE_COLUMNS = 1000
export const MAX_PICTURE_ROWS = 3000

/** The flowchart grid may hold this many cells. The largest test diagram needs about 600, so this is generous. */
export const MAX_GRID_CELLS = 250_000

/** Subgraphs and composite states may be nested this deep; each level adds a frame ring to the grid. */
export const MAX_NESTING_DEPTH = 30

/** A flowchart or state diagram may have this many edges; the parser stops there, before `&` groups and long files multiply them. */
export const MAX_EDGES = 5000

/** Only every n-th call of checkBudget reads the clock; a clock read costs about 30 ns. */
const CLOCK_EVERY = 16

/** The drawing was stopped because of a limit; the message says which and what to do. */
export class RenderLimitError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RenderLimitError'
  }
}

type Running = { deadline: number; now: () => number; calls: number; edges?: number }

let running: Running | undefined

/**
 * Starts the time budget of one drawing. Returns the function that ends it;
 * call it in a finally block. `now` is the clock, replaceable for tests.
 * A budget that is already running stays in charge (so a test can bring its own clock).
 */
export function startBudget(ms: number = MAX_RENDER_MS, now: () => number = Date.now): () => void {
  if (running) return () => {}
  const budget: Running = { deadline: now() + ms, now, calls: 0 }
  running = budget
  return () => { if (running === budget) running = undefined }
}

let countedCells: number | undefined

/** Reports the cells of a canvas just created; counted only inside countCanvasCells, so normal drawing is not affected. */
export function noteCanvasCells(columns: number, rows: number): void {
  if (countedCells !== undefined) countedCells += columns * rows
}

/** Runs `work` and returns how many canvas cells it created (mkCanvas, mkRoleCanvas, the writes kept by a CellLayer): the memory a drawing allocates, without a clock. */
export function countCanvasCells(work: () => void): number {
  const outer = countedCells
  countedCells = 0
  try {
    work()
    return countedCells
  } finally {
    countedCells = outer
  }
}

/** Tells the budget how many edges the diagram has, so the message can name them. */
export function noteEdgeCount(edges: number): void {
  if (running) running.edges = edges
}

/** The clock of the running budget, Date.now outside one; measure durations with it so tests can bring their own clock. */
export function budgetNow(): number {
  return running ? running.now() : Date.now()
}

/** Milliseconds left in the running budget; Infinity outside one. */
export function budgetLeftMs(): number {
  return running ? running.deadline - running.now() : Infinity
}

/**
 * Throws a RenderLimitError once the budget is used up. Does nothing outside
 * a running budget. Cheap enough for loops: the clock is read every
 * CLOCK_EVERY-th call only, so call it once per unit of work that is not tiny.
 */
export function checkBudget(): void {
  const budget = running
  if (!budget || ++budget.calls % CLOCK_EVERY !== 0) return
  if (budget.now() <= budget.deadline) return
  const edges = budget.edges === undefined ? '' : ` (about ${budget.edges} edges)`
  throw new RenderLimitError(
    `The diagram is too complex to draw within ${MAX_RENDER_MS / 1000} seconds${edges}. Split it into smaller diagrams.`,
  )
}

/** A stack overflow becomes a RenderLimitError, anything else is returned as it is. */
export function asLimitError(err: unknown): unknown {
  if (err instanceof RangeError && /call stack/i.test(err.message)) {
    return new RenderLimitError('The diagram is too deeply nested to draw. Flatten it or split it into smaller diagrams.')
  }
  return err
}

/** Throws a RenderLimitError if a picture of `columns` x `rows` characters exceeds the limits. */
export function checkPictureSize(columns: number, rows: number): void {
  if (columns > MAX_PICTURE_COLUMNS) {
    throw new RenderLimitError(`The picture would be ${columns} columns wide, at most ${MAX_PICTURE_COLUMNS}. Shorten the labels or split the diagram.`)
  }
  if (rows > MAX_PICTURE_ROWS) {
    throw new RenderLimitError(`The picture would be ${rows} rows high, at most ${MAX_PICTURE_ROWS}. Split the diagram into smaller ones.`)
  }
}

/** Throws a RenderLimitError if a grid of `cells` cells is more than the picture limits allow. */
export function checkGridCells(cells: number): void {
  if (cells > MAX_GRID_CELLS) {
    throw new RenderLimitError('The diagram is too large to lay out: too many nodes or too many edges at one node. Split it into smaller diagrams.')
  }
}

/** Throws a RenderLimitError if `depth` levels of nested subgraphs or composite states are more than MAX_NESTING_DEPTH. */
export function checkNestingDepth(depth: number): void {
  if (depth > MAX_NESTING_DEPTH) {
    throw new RenderLimitError(`Subgraphs are nested ${depth} levels deep, at most ${MAX_NESTING_DEPTH}. Flatten the nested subgraphs or composite states.`)
  }
}

/** Throws a RenderLimitError if a diagram would have `edges` edges, more than MAX_EDGES. Call it before creating them. */
export function checkEdgeCount(edges: number): void {
  if (edges > MAX_EDGES) {
    throw new RenderLimitError(`The diagram has more than ${MAX_EDGES} edges (${edges} would be needed). Split it into smaller diagrams.`)
  }
}
