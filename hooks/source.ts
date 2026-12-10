// Prepares Mermaid text for the renderer and detects the diagram type. Which
// types exist is known only to the engine's registry (engine/registry.ts).

import { detectDiagram, readDiagramConfig, type DiagramConfig, type DiagramKind } from '../engine/index.js'

export type { DiagramKind }
export { SUPPORTED_NAMES } from '../engine/index.js'

export type Prepared = {
  text: string
  /** 1-based line of the header line in the original source (after converting line endings). */
  headerLine: number
  /** Settings from init directives and frontmatter. */
  config: DiagramConfig
  /** What could not be read of them. */
  configWarnings: string[]
}

/** Removes leading whitespace and tells how many line breaks it held. */
function trimStartCounting(text: string): { text: string; lines: number } {
  const trimmed = text.trimStart()
  const removed = text.slice(0, text.length - trimmed.length)
  return { text: trimmed, lines: removed.split('\n').length - 1 }
}

/**
 * Removes what the renderer does not understand: a code fence, frontmatter,
 * comments and blank lines before the header line, Windows line endings.
 * Also tells where the header line was in the original source: the lines
 * after it stay as they are, so original line = headerLine + line - 1.
 */
export function prepare(source: string): Prepared {
  let skipped = 0
  const strip = (text: string): string => {
    const start = trimStartCounting(text)
    skipped += start.lines
    return start.text.trimEnd()
  }
  let text = strip(source.replace(/\r\n?/g, '\n'))

  // ```mermaid ... ``` or ~~~mermaid ... ~~~
  const fence = text.match(/^(```|~~~)[ \t]*(mermaid)?[^\n]*\n([\s\S]*?)\n?\1\s*$/i)
  if (fence) {
    skipped += 1
    text = strip(fence[3] ?? '')
  }

  // Settings: init directives (blanked, they may span lines) and frontmatter config
  const read = readDiagramConfig(text)
  text = strip(read.text)

  // Frontmatter --- ... ---
  const front = text.match(/^---\n[\s\S]*?\n---\n?/)
  if (front) {
    skipped += front[0].split('\n').length - 1
    text = strip(text.slice(front[0].length))
  }

  // Comments and blank lines before the header line
  const lines = text.split('\n')
  while (lines.length > 0 && (lines[0]!.trim() === '' || lines[0]!.trim().startsWith('%%'))) {
    lines.shift()
    skipped++
  }
  if (lines.length === 0) return { text: '', headerLine: 1, config: read.config, configWarnings: read.warnings }

  // "graph" or "flowchart" without a direction: Mermaid then uses TB
  const head = lines[0]!.trim()
  lines[0] = /^(graph|flowchart)$/i.test(head) ? `${head} TD` : head

  return { text: lines.join('\n'), headerLine: skipped + 1, config: read.config, configWarnings: read.warnings }
}

/** The normalized text alone, see prepare. */
export function normalize(source: string): string {
  return prepare(source).text
}

/** The diagram type from the header line of normalized text, if supported. */
export function detectKind(text: string): DiagramKind | undefined {
  return detectDiagram(text)?.kind
}
