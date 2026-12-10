import { ARROW_REGEX, TEXT_ARROW_REGEX } from './parse-edge-line.js'
import { ID_PART, idRegex } from './parse-shared.js'

// ============================================================================
// Flowchart statement splitter
//
// Mermaid ends a statement at ";", like at a line break (SEMI in flow.jison).
// A ";" inside text does not end a statement: in node text (brackets, A>text]
// and quotes) and in edge labels (|..| and "-- text -->"). After a style
// statement (style, classDef, linkStyle) a ";" in front of a property separates
// properties instead, so it is joined back on (see joinStyleProperties).
// ============================================================================

/** A statement that sets styles. Its ";" separates properties, not statements. */
const STYLE_STATEMENT_REGEX = /^(style|classDef|linkStyle)\s/

/** Looks like one CSS property such as `fill:#f00`. `A:::class` does not match. */
const STYLE_PROPERTY_REGEX = /^[\w-]+\s*:(?!:)/

const OPENING_BRACKETS = '[({'
const CLOSING_BRACKETS = '])}'

/** One character of a node name. A ">" right after it opens node text. */
const ID_CHARACTER = idRegex(`[${ID_PART}.]`)

/**
 * Split one source line into flowchart statements at ";".
 * Empty statements are dropped, so "A-->B ;; B-->C" gives two statements.
 */
export function splitFlowchartStatements(line: string): string[] {
  const statements: string[] = []
  let current = ''
  let depth = 0
  for (let i = 0; i < line.length; i++) {
    const textLength = textLengthAt(line, i, depth)
    if (textLength > 0) {
      current += line.slice(i, i + textLength)
      i += textLength - 1
      continue
    }
    const char = line[i]!
    if (char === ';' && depth === 0) {
      statements.push(current)
      current = ''
      continue
    }
    if (opensText(line, i, depth)) depth++
    else if (CLOSING_BRACKETS.includes(char) && depth > 0) depth--
    current += char
  }
  statements.push(current)
  const trimmed = statements.map(statement => statement.trim()).filter(statement => statement !== '')
  return joinStyleProperties(trimmed)
}

/**
 * A bracket opens node text, and so does ">" right after a node name (A>text]).
 * Inside text a ">" (as in "line1<br>line2") does not open another one.
 */
function opensText(line: string, i: number, depth: number): boolean {
  const char = line[i]!
  if (OPENING_BRACKETS.includes(char)) return true
  return depth === 0 && char === '>' && ID_CHARACTER.test(line[i - 1] ?? '')
}

/**
 * Join property parts back onto the style statement before them. In
 * "style A fill:#f00;stroke:#333" the ";" separates properties, not statements.
 */
function joinStyleProperties(statements: string[]): string[] {
  const joined: string[] = []
  for (const statement of statements) {
    const previous = joined[joined.length - 1]
    if (previous !== undefined && STYLE_STATEMENT_REGEX.test(previous) && STYLE_PROPERTY_REGEX.test(statement)) {
      joined[joined.length - 1] = `${previous};${statement}`
    } else {
      joined.push(statement)
    }
  }
  return joined
}

/**
 * How many characters from position i are text that a ";" must not split.
 * Returns 0 when no such text starts at position i.
 */
function textLengthAt(line: string, i: number, depth: number): number {
  if (line[i] === '"') return spanTo(line, i, '"')
  if (depth > 0) return 0
  if (line[i] === '|') return spanTo(line, i, '|')
  return arrowLengthAt(line, i)
}

/** Length of an arrow with its label starting at position i, or 0 if none starts there. */
function arrowLengthAt(line: string, i: number): number {
  const rest = line.slice(i)
  const arrow = rest.match(ARROW_REGEX) ?? rest.match(TEXT_ARROW_REGEX)
  return arrow ? arrow[0]!.length : 0
}

/** Length from position i through the next `closer`, or to the end of the line if there is none. */
function spanTo(line: string, i: number, closer: string): number {
  const end = line.indexOf(closer, i + 1)
  return end < 0 ? line.length - i : end - i + 1
}
