// ============================================================================
// Gantt date formats
//
// Reads and writes dates in the dayjs format of `dateFormat`. The tokens are
// YYYY YY MM M DD D HH H mm m ss s; text in [brackets] stands for itself. `X`
// and `x` as the whole format mean a timestamp in seconds or milliseconds.
// A date is only taken as written, so "2024-02-30" is no date.
// ============================================================================

import { checkBudget } from '../../core/budget.js'
import { daysInMonth, fieldsOf, timeOf, type Fields } from './calendar.js'

interface Token {
  /** How many digits the token reads, at least and at most. */
  digits: readonly [min: number, max: number]
  read(fields: Fields, value: number): void
  write(fields: Fields): string
}

const pad = (value: number, width: number) => String(value).padStart(width, '0')

/** A token for a field, written with `width` digits when it is padded. */
function numeric(
  digits: Token['digits'],
  field: keyof Fields,
  width: number,
): Token {
  return {
    digits,
    read: (fields, value) => { fields[field] = value },
    write: fields => pad(fields[field], width),
  }
}

const TOKENS: Record<string, Token> = {
  YYYY: numeric([4, 4], 'year', 4),
  YY: {
    digits: [2, 2],
    read: (fields, value) => { fields.year = value + (value > 68 ? 1900 : 2000) },
    write: fields => pad(fields.year % 100, 2),
  },
  MM: numeric([2, 2], 'month', 2),
  M: numeric([1, 2], 'month', 1),
  DD: numeric([2, 2], 'day', 2),
  D: numeric([1, 2], 'day', 1),
  HH: numeric([2, 2], 'hour', 2),
  H: numeric([1, 2], 'hour', 1),
  mm: numeric([2, 2], 'minute', 2),
  m: numeric([1, 2], 'minute', 1),
  ss: numeric([2, 2], 'second', 2),
  s: numeric([1, 2], 'second', 1),
}

const PIECE = /\[([^\]]*)\]|YYYY|YY|MM|M|DD|D|HH|H|mm|m|ss|s|[^]/g

/** A piece of a format: a token, or text that must stand as it is. */
type Piece = { token: Token } | { literal: string }

function piecesOf(format: string): Piece[] {
  return [...format.matchAll(PIECE)].map(([piece, bracketed]) => {
    const token = bracketed === undefined ? TOKENS[piece] : undefined
    return token ? { token } : { literal: bracketed ?? piece }
  })
}

/** The fields a date without them starts from; a date of only a time falls on this day. */
const EPOCH_DAY: Fields = { year: 1970, month: 1, day: 1, hour: 0, minute: 0, second: 0 }

function validFields(fields: Fields): boolean {
  return fields.month >= 1 && fields.month <= 12
    && fields.day >= 1 && fields.day <= daysInMonth(fields.year, fields.month)
    && fields.hour < 24 && fields.minute < 60 && fields.second < 60
}

/** The moment `text` names in `format`, undefined if it does not fit the format; a time of day at the end of the format may be missing, as in dayjs. */
export function parseDate(text: string, format: string): number | undefined {
  const spec = format.trim()
  if (spec === 'X' || spec === 'x') {
    return /^\d+$/.test(text) ? Number(text) * (spec === 'X' ? 1000 : 1) : undefined
  }
  const withoutTime = spec.replace(/[ T]+[Hms:.\s]+$/, '')
  return parseWith(text, spec) ?? (withoutTime === spec ? undefined : parseWith(text, withoutTime))
}

/** The moment `text` names in exactly this format. */
function parseWith(text: string, spec: string): number | undefined {
  const pieces = piecesOf(spec)
  const values = matchPieces(text, pieces)
  if (values === undefined) return undefined
  const fields = { ...EPOCH_DAY }
  pieces.flatMap(piece => ('token' in piece ? [piece.token] : [])).forEach((token, i) => token.read(fields, values[i]!))
  return validFields(fields) ? timeOf(fields) : undefined
}

/**
 * The numbers the tokens read from `text`, undefined if the text does not fit
 * the pieces. A token with one or two digits takes two when it can, and one
 * when the rest needs it (what a regular expression would find, but without
 * its exponential backtracking: a position that failed once is not tried again).
 */
function matchPieces(text: string, pieces: Piece[]): number[] | undefined {
  const failed = new Set<number>()
  const values: number[] = []
  const matchFrom = (index: number, position: number): boolean => {
    if (index === pieces.length) return position === text.length
    const key = index * (text.length + 1) + position
    if (failed.has(key)) return false
    checkBudget()
    const piece = pieces[index]!
    if ('literal' in piece) {
      if (text.startsWith(piece.literal, position) && matchFrom(index + 1, position + piece.literal.length)) return true
    } else {
      const [min, max] = piece.token.digits
      for (let width = max; width >= min; width--) {
        const digits = text.slice(position, position + width)
        if (digits.length !== width || !/^\d+$/.test(digits)) continue
        values.push(Number(digits))
        if (matchFrom(index + 1, position + width)) return true
        values.pop()
      }
    }
    failed.add(key)
    return false
  }
  return matchFrom(0, 0) ? values : undefined
}

/** `time` written in `format`. */
export function formatDate(time: number, format: string): string {
  const fields = fieldsOf(time)
  return piecesOf(format.trim()).map(piece => ('token' in piece ? piece.token.write(fields) : piece.literal)).join('')
}
