// Suggests a supported diagram type for a mistyped header word.
// Idea adapted from zombie-mermaid (github.com/dfadler/zombie-mermaid, commit dc99060), MIT License,
// Copyright (c) 2026 Craft Docs, Copyright (c) 2026 Dustin Fadler.

import { SUPPORTED_NAMES } from './source.js'

const MIN_PREFIX_LENGTH = 4

/** The header words of all supported kinds, e.g. "flowchart", "graph", "stateDiagram". */
const KEYWORDS = SUPPORTED_NAMES.split(/[,/]/).map(word => word.trim())

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      const substitution = previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)
      row.push(Math.min(substitution, previous[j]! + 1, row[j - 1]! + 1))
    }
    previous = row
  }
  return previous[b.length]!
}

function resembles(word: string, keyword: string): boolean {
  if (word.length >= MIN_PREFIX_LENGTH && (word.startsWith(keyword) || keyword.startsWith(word))) return true
  return editDistance(word, keyword) <= Math.max(1, Math.floor(word.length / 4))
}

/** The supported header word the first word of `head` resembles, undefined if none or if it is exact. */
export function suggestHeader(head: string): string | undefined {
  const first = head.trim().split(/\s+/)[0] ?? ''
  const word = first.toLowerCase()
  const match = KEYWORDS.find(keyword => resembles(word, keyword.toLowerCase()))
  return match !== undefined && match !== first ? match : undefined
}
