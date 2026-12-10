// Message texts adapted from zombie-mermaid (github.com/dfadler/zombie-mermaid, commit dc99060), MIT License, Copyright (c) 2026 Craft Docs, Copyright (c) 2026 Dustin Fadler.
//
// Checks for entity relationship diagrams.

import { WORD_CARDINALITIES } from '../../engine/diagrams/er/parser.js'
import { hintAt, OpenerStack, stripQuoted, trackBraces, unclosedBraceHints } from './common.js'
import type { SourceLine, SyntaxCheck, SyntaxHint } from './hint.js'

const RELATION = /[|o}{]{2}(--|\.\.)[|o}{]{2}/
const LINE_MARKER = /\s(--|\.\.|---|-->)\s/

// A lone token between two names that tries to be a cardinality, e.g. "||-||" or "||==o{".
const SPEC_ATTEMPT = /^\S+\s+(\S+)\s+\S+(?:\s*:.*)?$/
const LINE_ATTEMPT = /--|\.\.|\.-|-\./
const SYMBOL_RUN = /^[|o}{=.-]{2,}$/
const ATTRIBUTE = /^\S+\s+\S+(?:\s+(.+))?$/
const ATTRIBUTE_KEY = /^[PFU]K$/i

// Lines of a statement that may hold `--` or `to` in free text.
const STATEMENT = /^(?:title|style|classDef|class|direction|accTitle|accDescr)(?=\s|$)/i

// `A <words> to|optionally to <words> B [: label]`, the word form of a relationship.
const WORD_FORM = /^\S+\s+(.+?)\s+(?:optionally to|to)\s+(.+?)\s+\S+?(?:\s*:\s*(.*))?$/i

const MISSING_LABEL_MESSAGE = 'ER relationship is missing a ": label" at the end, e.g. "A ||--o{ B : places".'
const CARDINALITY_RULE = 'Each side must be one of ||, |o, }|, }o, o|, |{, o{, joined by -- or .. (e.g. "||--o{").'

function looksLikeCardinality(token: string): boolean {
  return LINE_ATTEMPT.test(token) || (SYMBOL_RUN.test(token) && /[|}{=]/.test(token))
}

function cardinalityHints(src: SourceLine, bare: string): SyntaxHint[] {
  const token = bare.match(SPEC_ATTEMPT)?.[1]
  if (token === undefined || !looksLikeCardinality(token)) return []
  return [hintAt(src, `Invalid ER relationship cardinality "${token}". ${CARDINALITY_RULE}`)]
}

/** Keys after the type and name of an attribute line: PK, FK or UK, no other words. */
function attributeHints(src: SourceLine): SyntaxHint[] {
  const rest = src.text.trim().match(ATTRIBUTE)?.[1]?.replace(/"[^"]*"/, '').trim()
  if (!rest) return []
  if (rest.split(/[\s,]+/).filter(Boolean).every(word => ATTRIBUTE_KEY.test(word))) return []
  return [hintAt(src, `Invalid ER attribute keys "${rest}"; use PK, FK or UK separated by commas.`)]
}

function isCardinalityWord(word: string): boolean {
  return Object.hasOwn(WORD_CARDINALITIES, word.toLowerCase())
}

/** Hints for the word form: a side that is no cardinality word, or a missing label. */
function wordFormHints(src: SourceLine, bare: string): SyntaxHint[] {
  const match = bare.match(WORD_FORM)
  if (match === null) return []
  const unknown = [match[1]!, match[2]!].filter(word => !isCardinalityWord(word))
  if (unknown.length > 0) {
    const words = Object.keys(WORD_CARDINALITIES).map(word => `"${word}"`).join(', ')
    return [hintAt(src, `Unknown ER cardinality word "${unknown[0]}". Each side must be one of ${words}.`)]
  }
  return match[3] === undefined ? [hintAt(src, MISSING_LABEL_MESSAGE)] : []
}

function relationshipHints(src: SourceLine, bare: string): SyntaxHint[] {
  if (STATEMENT.test(bare)) return []
  if (RELATION.test(bare)) return bare.includes(':') ? [] : [hintAt(src, MISSING_LABEL_MESSAGE)]
  const marker = bare.match(LINE_MARKER)
  if (marker !== null) return [hintAt(src, `Invalid ER relationship cardinality "${marker[1]}". ${CARDINALITY_RULE}`)]
  return [...cardinalityHints(src, bare), ...wordFormHints(src, bare)]
}

export const checkEr: SyntaxCheck = lines => {
  const hints: SyntaxHint[] = []
  const braces = new OpenerStack()
  for (const src of lines) {
    const bare = stripQuoted(src.text.trim())
    const inBody = braces.size > 0
    // The braces in cardinalities (||--o{) do not open a block.
    hints.push(...trackBraces(braces, src, bare.replace(new RegExp(RELATION.source, 'g'), '')))
    if (inBody && braces.size > 0) hints.push(...attributeHints(src))
    if (!inBody && braces.size === 0) hints.push(...relationshipHints(src, bare))
  }
  return [...hints, ...unclosedBraceHints(braces)]
}
