// The /mermaid <file> command: parse the arguments, take the Mermaid text out
// of the file and wrap or unwrap the output. Reading the file and drawing
// happen in register.tsx.

import { sanitizeInline } from './sanitize.js'

// register.tsx writes the name as the literal 'mermaid', otherwise
// `claude plugin validate` does not find the command. Keep both in sync.
export const COMMAND = 'mermaid'
export const ASCII_FLAG = '--ascii'
export const ARGUMENT_HINT = `[${ASCII_FLAG}] <file>`
export const COMMAND_DESCRIPTION = 'Draws a .mmd file or the first Mermaid block of a .md file'

export type CommandArgs = { ok: true; path: string; ascii: boolean } | { ok: false; error: string }

export const USAGE = `Usage: /${COMMAND} ${ARGUMENT_HINT}
${COMMAND_DESCRIPTION}.
${ASCII_FLAG} draws with ASCII characters only (+-|>).`

/**
 * Parses `[--ascii] <file>`. A quoted path stays exactly as written, even
 * with several spaces or `--ascii` inside. Without quotes, single spaces in
 * the path are allowed.
 */
export function parseArgs(args: string): CommandArgs {
  let ascii = false
  let quoted: string | undefined
  const words: string[] = []
  for (const m of args.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) {
    const inQuotes = m[1] ?? m[2]
    if (inQuotes !== undefined) quoted ??= inQuotes
    else if (m[3] === ASCII_FLAG) ascii = true
    else words.push(m[3]!)
  }
  const path = (quoted ?? words.join(' ')).trim()
  if (path === '') return { ok: false, error: `No file given.\n${USAGE}` }
  return { ok: true, path, ascii }
}

/**
 * Turns the typed path into one that `$.fs.read` can read: a leading `@`
 * (file completion) is dropped, `~` becomes the home directory if known.
 */
export function resolvePath(path: string, home: string | undefined): string {
  const plain = path.startsWith('@') ? path.slice(1) : path
  if (home === undefined || home === '') return plain
  if (plain === '~') return home
  if (plain.startsWith('~/')) return `${home.replace(/\/+$/, '')}/${plain.slice(2)}`
  return plain
}

/**
 * Finds the first code block with the language `mermaid`, following
 * CommonMark: the closing fence uses the same character and is at least as
 * long, an unclosed block runs to the end. Blocks of other languages are
 * skipped entirely, so an example inside an outer block does not count.
 */
function firstMermaidBlock(lines: string[]): string | undefined {
  for (let i = 0; i < lines.length; i++) {
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]!)
    if (!open) continue
    const fence = open[1]!
    const info = open[2]!.trim()
    if (fence.startsWith('`') && info.includes('`')) continue
    const closing = new RegExp(`^ {0,3}${fence[0] === '`' ? '`' : '~'}{${fence.length},}[ \\t]*$`)
    let end = i + 1
    while (end < lines.length && !closing.test(lines[end]!)) end++
    if (/^mermaid(\s|$)/i.test(info)) return lines.slice(i + 1, end).join('\n')
    i = end
  }
  return undefined
}

/**
 * Takes the Mermaid text out of a file's content: the first Mermaid block if
 * there is one, otherwise the whole content unless the file is Markdown.
 */
export function mermaidFrom(path: string, content: string): { ok: true; source: string } | { ok: false; error: string } {
  const text = content.replace(/\r\n?/g, '\n')
  const block = firstMermaidBlock(text.split('\n'))
  if (block !== undefined) return { ok: true, source: block }
  if (/\.(md|markdown|mdx)$/i.test(path)) {
    return { ok: false, error: `${sanitizeInline(path)} contains no Mermaid block (\`\`\`mermaid).` }
  }
  return { ok: true, source: text }
}

/** The file name without folders, used as the title above the picture. */
export function fileTitle(path: string): string {
  return sanitizeInline(path.split(/[\\/]/).filter(part => part !== '').pop() ?? path)
}

/**
 * The command output is stored in the transcript as a code block. That way
 * it still shows a picture rather than flowing text when no colored rows are
 * remembered (after a restart). Like in CommonMark the fence is longer than
 * any run of backticks inside, so a line of backticks in the picture cannot end it.
 */
const FENCE_START = /^(`{3,})text\n/

function fenceFor(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map(run => run.length))
  return '`'.repeat(Math.max(3, longest + 1))
}

/** Plain reasons for the error codes a read of a file usually fails with. */
const READ_REASONS: Record<string, string> = {
  ENOENT: 'no such file',
  EACCES: 'permission denied',
  EISDIR: 'is a directory',
}

/**
 * The message for a file that cannot be read. The host's error already starts
 * with the mod's name, which the host puts in front of the whole message again,
 * and it repeats the full path: shown are only the path as typed and the reason.
 */
export function readFailure(path: string, err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  const known = message.match(/\bE[A-Z]+\b/g)?.map(code => READ_REASONS[code]).find(reason => reason !== undefined)
  const reason = known ?? message.replace(/^[\w-]+: /, '')
  return `${sanitizeInline(path)} cannot be read: ${sanitizeInline(reason)}`
}

export function wrapOutput(text: string): string {
  const fence = fenceFor(text)
  return `${fence}text\n${text}\n${fence}`
}

/**
 * The engine stores the output with the mod's name in front
 * (`chatmaid: ` and then the code block) and passes exactly
 * that to the render hook. Returns the output without that prefix, as
 * `wrapOutput` built it, or undefined if it is not a picture.
 */
export function outputOf(shown: string): string | undefined {
  // Before the fence there is nothing, or only the prefix "<name>: " on the same line.
  const start = /^((?:[^\n]*: )?)(`{3,})text\n/.exec(shown)
  if (!start || !shown.endsWith(`\n${start[2]}`)) return undefined
  return shown.slice(start[1]!.length)
}

/** The text inside the code block of an output built by `wrapOutput`. */
export function unwrapOutput(output: string): string {
  const fence = FENCE_START.exec(output)?.[1] ?? '```'
  return output.slice(fence.length + 'text\n'.length, -(fence.length + 1))
}
