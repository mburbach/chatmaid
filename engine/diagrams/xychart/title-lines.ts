// ============================================================================
// XY chart title lines
//
// A title is split into lines (<br> tags and literal \n), each line trimmed,
// then wrapped at spaces to the width of the picture. A word longer than the
// width is cut hard. Lengths count code points, so emoji are not split.
// ============================================================================

import { normalizeBrTags, splitLines } from '../../core/multiline-draw.js'

/** The lines of a title for a picture of `width` cells; none for a missing or blank title. */
export function titleLines(title: string | undefined, width: number): string[] {
  if (!title) return []
  return splitLines(normalizeBrTags(title))
    .map(line => line.trim())
    .filter(line => line !== '')
    .flatMap(line => wrapWords(line, width))
}

/** A word cut into pieces of at most `width` code points. */
function cutWord(word: string, width: number): string[] {
  const chars = Array.from(word)
  const pieces: string[] = []
  for (let i = 0; i < chars.length; i += width) pieces.push(chars.slice(i, i + width).join(''))
  return pieces
}

function wrapWords(text: string, width: number): string[] {
  const lines: string[] = []
  for (const word of text.split(/\s+/).flatMap(w => cutWord(w, Math.max(1, width)))) {
    const last = lines.at(-1)
    if (last !== undefined && Array.from(last).length + 1 + Array.from(word).length <= width) {
      lines[lines.length - 1] = `${last} ${word}`
    } else lines.push(word)
  }
  return lines
}
