// ============================================================================
// Line handlers — the shared shape of the line-by-line parsers
//
// Each parser keeps a list of handlers, one per kind of line. The first
// handler that recognises a line wins, so the order of the list matters.
// ============================================================================

/** A line handler returns true when it recognised the line. */
export type LineHandler<C> = (line: string, ctx: C) => boolean

/** Run the handlers in order until one recognises the line. */
export function runHandlers<C>(handlers: LineHandler<C>[], line: string, ctx: C): boolean {
  return handlers.some(handler => handler(line, ctx))
}
