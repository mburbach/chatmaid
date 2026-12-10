// Cleans foreign text before anything reads it: control and bidi characters
// could hide parts of a diagram or fake terminal output. One place for all
// diagram kinds, titles and paths.

/** Limits for the diagram source, checked in render(). */
export const MAX_SOURCE_CHARS = 50_000
export const MAX_LINE_CHARS = 2_000

const REPLACEMENT = '�'

// C0 except \t and \n, DEL, C1, the bidi controls and the line and paragraph separators.
const UNSAFE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g

/** Line breaks become \n, a tab one space, other control and bidi characters U+FFFD. */
export function sanitize(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(UNSAFE, REPLACEMENT)
}

/**
 * Safety net for the finished output: replaces control and bidi characters
 * like sanitize, but leaves tabs and line breaks alone. Text can get new ones
 * after sanitize(), e.g. when JSON escapes in a directive are decoded.
 */
export function stripUnsafe(text: string): string {
  return text.replace(UNSAFE, REPLACEMENT)
}

/** Same for a single-line text (title, file name, path): line breaks are replaced too. */
export function sanitizeInline(text: string): string {
  return sanitize(text).replace(/\n/g, REPLACEMENT)
}

/** The message if the source is too large or a line too long, else undefined. */
export function limitError(text: string): string | undefined {
  if (text.length > MAX_SOURCE_CHARS) {
    return `The diagram is too large: ${text.length} characters, at most ${MAX_SOURCE_CHARS}.`
  }
  const lines = text.split('\n')
  const at = lines.findIndex(line => line.length > MAX_LINE_CHARS)
  if (at < 0) return undefined
  return `Line ${at + 1} is too long: ${lines[at]!.length} characters, at most ${MAX_LINE_CHARS}.`
}
