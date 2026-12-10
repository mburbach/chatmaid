// ============================================================================
// GitGraph options
//
// Commands carry options as `key: value` pairs (`id: "init" tag: "v1"`). The
// value is a quoted text or one word.
// ============================================================================

const OPTION = /(\w+)\s*:\s*("[^"]*"|\S+)/g

export interface Options {
  /** The values by lower-case key, quotes removed. */
  values: Map<string, string>
  /** What stood before and between the options, trimmed. */
  rest: string
}

export function unquote(text: string): string {
  return text.startsWith('"') && text.endsWith('"') && text.length >= 2 ? text.slice(1, -1) : text
}

export function readOptions(text: string): Options {
  const values = new Map<string, string>()
  for (const [, key, value] of text.matchAll(OPTION)) values.set(key!.toLowerCase(), unquote(value!))
  return { values, rest: text.replace(OPTION, '').trim() }
}
