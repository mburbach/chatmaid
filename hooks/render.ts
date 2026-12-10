// The seam between the mod and the renderer: the only file that draws with
// the engine in engine/ (source.ts only asks it for the diagram type). It
// prepares the Mermaid text, checks the diagram type and returns either the
// picture or a readable error.

import { clip } from '../engine/core/clip.js'
import { asLimitError, RenderLimitError, renderMermaid, startBudget } from '../engine/index.js'
import { rowText, trimRowEnd, type Segment } from './roles.js'
import { suggestHeader } from './header-suggestion.js'
import { detectKind, prepare, SUPPORTED_NAMES, type DiagramKind } from './source.js'
import { show } from './syntax/common.js'
import { bulletList, formatHint, limitHints } from './syntax/format.js'
import { checkSyntax } from './syntax/index.js'
import { limitError, sanitize, sanitizeInline, stripUnsafe } from './sanitize.js'

/** A warning quotes at most 60 characters of the input; this caps the whole message. */
const MAX_WARNING = 240

export type RenderOptions = {
  /** ASCII characters only (+-|>) instead of Unicode box drawing. */
  useAscii?: boolean
}

export type Drawn = {
  ok: true
  /** The picture as plain text, the way Claude receives it. */
  diagram: string
  /** The same picture as rows of segments with roles, for the display. */
  rows: Segment[][]
  kind: DiagramKind
  width: number
  height: number
  /** Hints at probable syntax errors (see syntax/index.ts), usually empty. */
  hints: string[]
}

/** `quotesInput`: the message repeats text of the diagram, so it must be passed on as data. */
export type Failed = { ok: false; error: string; quotesInput?: true }

export type RenderResult = Drawn | Failed

/**
 * Prepares, draws and checks a diagram. The time budget covers all of it,
 * and nothing throws: every failure comes back as an error message.
 */
export function render(source: string, options: RenderOptions = {}): RenderResult {
  const endBudget = startBudget()
  try {
    return renderWithinBudget(source, options)
  } catch (err) {
    return drawFailure(err)
  } finally {
    endBudget()
  }
}

function drawFailure(err: unknown): Failed {
  const cause = asLimitError(err)
  const message = cause instanceof Error ? cause.message : String(cause)
  const limit = cause instanceof RenderLimitError
  return { ok: false, error: stripUnsafe(`The diagram could not be drawn: ${message}`), ...(limit ? {} : { quotesInput: true as const }) }
}

function renderWithinBudget(source: string, options: RenderOptions): RenderResult {
  const clean = sanitize(source)
  const tooBig = limitError(clean)
  if (tooBig !== undefined) return { ok: false, error: tooBig }
  const { text, headerLine, config, configWarnings } = prepare(clean)
  if (text === '') {
    return { ok: false, error: 'The diagram is empty.' }
  }

  const kind = detectKind(text)
  if (kind === undefined) {
    const head = show(text.split('\n')[0]!)
    const suggestion = suggestHeader(head)
    const didYouMean = suggestion === undefined ? '' : ` Did you mean "${suggestion}"?`
    return {
      ok: false,
      error: `Line ${headerLine}: Diagram type "${head}" is not supported.${didYouMean} Supported: ${SUPPORTED_NAMES}.`,
      quotesInput: true,
    }
  }

  const warnings: string[] = [...configWarnings]
  const picture = renderMermaid(text, { useAscii: options.useAscii ?? false, config, onWarning: message => warnings.push(clip(message, MAX_WARNING)) })

  const rows = picture.map(row => trimRowEnd(row).map(segment => ({ ...segment, text: sanitizeInline(segment.text) })))
  while (rows.length > 0 && rows[0]!.length === 0) rows.shift()
  while (rows.length > 0 && rows[rows.length - 1]!.length === 0) rows.pop()

  const syntaxHints = checkSyntax(text, kind, config).map(hint => formatHint(hint, text, headerLine))
  const diagram = rows.map(rowText).join('\n')
  if (diagram.trim() === '') {
    const cause = syntaxHints.length > 0
      ? ` Probably a syntax error:\n${bulletList(limitHints(syntaxHints)).join('\n')}`
      : ' Does the diagram contain nodes or data?'
    return { ok: false, error: `The renderer returned an empty picture.${cause}`, quotesInput: true }
  }

  const hints = limitHints([...new Set([...syntaxHints, ...warnings].map(stripUnsafe))])
  const width = Math.max(...rows.map(row => [...rowText(row)].length))
  return { ok: true, diagram, rows, kind, width, height: rows.length, hints }
}
