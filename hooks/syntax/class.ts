// Message texts adapted from zombie-mermaid (github.com/dfadler/zombie-mermaid, commit dc99060), MIT License, Copyright (c) 2026 Craft Docs, Copyright (c) 2026 Dustin Fadler.
//
// Checks for class diagrams.

import { parseRelationship } from '../../engine/diagrams/class/parser.js'
import { hintAt, OpenerStack, stripQuoted, trackBraces } from './common.js'
import type { SourceLine, SyntaxCheck, SyntaxHint } from './hint.js'

// A line with one of these marks tries to be a relationship. Whether the engine
// draws it, its own parseRelationship decides.
const ARROW_ATTEMPT = /--|\.\.|<\./

// Statements and member lines that may hold an arrow without being a relationship.
const NOT_A_RELATIONSHIP = /^(?:note|click|link|callback|style|classDef|cssClass|class|direction|namespace|title|accTitle|accDescr)\b|^\S+\s*:|\(\)/i
const ANNOTATION_ATTEMPT = /^<</
const INLINE_ANNOTATION_BODY = /^class\s+\S+?\s*\{\s*(<<.*?)\s*\}$/
const CLASS_HEADER = /^class\s+([^\s{~]+)/i

function unclosedBodyHint(opener: SourceLine): SyntaxHint {
  const name = opener.text.trim().match(CLASS_HEADER)?.[1]
  if (name === undefined) return hintAt(opener, 'A curly brace { is not closed.')
  return hintAt(opener, `Unclosed class body for "${name}", expected a closing "}" before the diagram ends.`)
}

function relationshipHints(src: SourceLine, bare: string): SyntaxHint[] {
  const text = src.text.trim()
  if (!ARROW_ATTEMPT.test(bare) || NOT_A_RELATIONSHIP.test(text) || parseRelationship(text) !== null) return []
  const message = `Malformed class-diagram relationship, the line is not drawn. Expected "FROM ARROW TO", e.g. "Animal <|-- Duck".`
  return [hintAt(src, message)]
}

function isBrokenAnnotation(text: string): boolean {
  return ANNOTATION_ATTEMPT.test(text) && !text.endsWith('>>')
}

function annotationHint(src: SourceLine): SyntaxHint {
  return hintAt(src, 'Malformed class annotation, expected "<<name>>" (e.g. "<<interface>>").')
}

function memberHints(src: SourceLine): SyntaxHint[] {
  const text = src.text.trim()
  if (text === '}') return []
  if (isBrokenAnnotation(text)) return [annotationHint(src)]
  const rest = text.replace(/^[+\-#~]/, '')
  if (!rest.includes('(') || rest.includes(')')) return []
  const message = `Malformed class member, unclosed "(" in a method signature. Expected e.g. "+eat() void".`
  return [hintAt(src, message)]
}

function inlineAnnotationHints(src: SourceLine): SyntaxHint[] {
  const body = src.text.trim().match(INLINE_ANNOTATION_BODY)?.[1]
  return body !== undefined && isBrokenAnnotation(body) ? [annotationHint(src)] : []
}

export const checkClass: SyntaxCheck = lines => {
  const hints: SyntaxHint[] = []
  const braces = new OpenerStack()
  for (const src of lines) {
    const bare = stripQuoted(src.text.trim())
    const inBody = braces.size > 0
    hints.push(...trackBraces(braces, src, bare))
    if (inBody) hints.push(...memberHints(src))
    else hints.push(...relationshipHints(src, bare), ...inlineAnnotationHints(src))
  }
  return [...hints, ...braces.unclosed().map(unclosedBodyHint)]
}
