// Entry point of the mod: wires the tool, the command and the display hooks.
// The logic lives in the other files of hooks/, see docs/ARCHITECTURE.md.

import type { EngineInterface, Register } from 'claude-code'

import { schemeOf, type Scheme } from './colors.js'
import { ARGUMENT_HINT, COMMAND_DESCRIPTION, fileTitle, mermaidFrom, outputOf, parseArgs, readFailure, resolvePath, unwrapOutput, wrapOutput } from './command.js'
import { drawPlain, drawRows } from './draw.js'
import { framed, framedError, present, unframed, unframedError, RememberedRows } from './output.js'
import type { Failed } from './render.js'
import { render } from './render.js'
import { callLineInput, INPUT_SCHEMA, readInput, TOOL, TOOL_DESCRIPTION, TOOL_NAME } from './show-diagram.js'

/** Reads the theme (light or dark) for the divider colors. */
async function readScheme($: EngineInterface): Promise<Scheme | undefined> {
  return schemeOf((await $.config.list()).find(row => row.key === 'theme')?.value)
}

// Module level on purpose: register runs again when an option changes, and the
// colored rows of pictures already in the chat must survive that.
const remembered = new RememberedRows()

/** The error text, marked as data when it quotes the diagram. */
function errorText(failed: Failed): string {
  return failed.quotesInput ? framedError(failed.error) : failed.error
}
/** Light or dark, read before drawing and on every theme change. */
let scheme: Scheme | undefined

export const register: Register = (on, options) => {
  // Setting in /config: ASCII characters only (+-|>) for terminals without Unicode.
  const asciiByDefault = options.ascii === true

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.tool.register({
      name: TOOL_NAME,
      description: TOOL_DESCRIPTION,
      inputSchema: INPUT_SCHEMA,
      isDeferred: false,
    })
    // The name must match COMMAND in command.ts (a literal for claude plugin validate).
    await $.command.register({
      name: 'mermaid',
      description: COMMAND_DESCRIPTION,
      argumentHint: ARGUMENT_HINT,
    })
    return started
  })

  on('command.run', { command: 'mermaid' }, async ($, e) => {
    const args = parseArgs(e.args)
    if (!args.ok) return { text: args.error }

    const path = resolvePath(args.path, await $.env.get('HOME'))
    let content: string
    try {
      content = await $.fs.read(path)
    } catch (err) {
      return { text: readFailure(args.path, err) }
    }

    const found = mermaidFrom(path, content)
    if (!found.ok) return { text: found.error }

    scheme = await readScheme($)
    const drawn = render(found.source, { useAscii: args.ascii || asciiByDefault })
    if (!drawn.ok) return { text: errorText({ ...drawn, error: `${fileTitle(path)}: ${drawn.error}` }) }

    const { rows, data, notes } = present(drawn, fileTitle(path))
    const output = wrapOutput(framed(data, notes))
    remembered.remember(output, rows)
    return { text: output }
  })

  // When the user switches the theme, the divider colors follow.
  on('config.set', { key: 'theme' }, async (_$, e, next) => {
    const result = await next(e)
    scheme = schemeOf(e.value)
    return result
  })

  on('tool.call', { tool: TOOL }, async ($, e) => {
    scheme = await readScheme($)
    const read = readInput(e)
    if (!read.ok) return { deny: read.error }

    const drawn = render(read.input.source, { useAscii: asciiByDefault })
    if (!drawn.ok) return { deny: errorText(drawn) }

    const { rows, data, notes } = present(drawn, read.input.title)
    const result = framed(data, notes)
    remembered.remember(result, rows)
    return { result }
  })

  // The call line shows only the title instead of the whole Mermaid text.
  on('ui.render', { component: 'ToolUse', props: { tool: TOOL } }, (_$, e, next) =>
    next({ ...e, props: { ...e.props, input: callLineInput(e.props.input, e.props.isExpanded) } }),
  )

  // Draw the result as a picture.
  on('ui.render', { component: 'ToolResult', props: { tool: TOOL } }, ($, e, next) => {
    if (typeof e.props.output !== 'string') return next(e)
    if (e.props.isErrored) return next({ ...e, props: { ...e.props, output: unframedError(e.props.output) } })
    const rows = remembered.recall(e.props.output)
    const ui = $.ui.resolve(e)
    return rows ? drawRows(ui, rows, scheme) : drawPlain(ui, unframed(e.props.output))
  })

  // The same for the output of /mermaid. The engine passes the text with the
  // mod's name in front, outputOf removes it. Error messages have no code
  // block and stay as the engine draws them.
  on('ui.render', { component: 'CommandOutput', props: { command: 'mermaid' } }, ($, e, next) => {
    if (e.props.isErrored) return next(e)
    const output = outputOf(e.props.text)
    if (output === undefined) return next({ ...e, props: { ...e.props, text: unframedError(e.props.text) } })
    const rows = remembered.recall(output)
    const ui = $.ui.resolve(e)
    return rows ? drawRows(ui, rows, scheme) : drawPlain(ui, unframed(unwrapOutput(output)))
  })
}
