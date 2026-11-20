import { ExternalTokenizer, type InputStream } from '@lezer/lr'
import {
  Key,
  Word,
  Bare,
  ValueString,
  RefValue,
  ItemRef,
  PickOpen,
  ValuePickOpen,
  Sigil,
  CallOpen,
  ValueComma,
  RangeDots,
  NestedOpen,
  Or,
  Minus,
  String as StringToken,
} from './parser.terms.ts'
import { readString } from './strings.ts'

const SPACE = /\s/
const isSpace = (c: number) => c >= 0 && SPACE.test(String.fromCharCode(c))
const OPEN = 40, // (
  CLOSE = 41, // )
  QUOTE = 34, // "
  COLON = 58,
  COMMA = 44,
  DOT = 46,
  MINUS = 45,
  HASH = 35
const isIdentifierStart = (c: number) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95
const isIdentifier = (c: number) => isIdentifierStart(c) || (c >= 48 && c <= 57) || c === DOT
// Characters that end a search word.
const endsWord = (c: number) => c < 0 || isSpace(c) || c === OPEN || c === CLOSE || c === QUOTE
// Characters that end a bare term value; `..` (a range) is checked separately.
const endsValue = (c: number) => endsWord(c) || c === COMMA
export const sigils = ['>=', '<=', '>', '<', '=']

// The length of the quoted string here (`"…"` or `#"…"#`), if one starts here.
function stringLength(input: InputStream) {
  if (input.next !== QUOTE && input.next !== HASH) return
  return readString(i => input.peek(i), 0)?.to
}

// Term values must touch the token before them: whitespace ends a term.
function adjacent(input: InputStream) {
  const previous = input.peek(-1)
  return previous >= 0 && !isSpace(previous)
}

export const words = new ExternalTokenizer(
  (input, stack) => {
    const next = input.next
    if (next < 0) return

    // Inside a term value.
    if (adjacent(input)) {
      if (next === OPEN && stack.canShift(NestedOpen)) return input.acceptToken(NestedOpen, 1)
      if (next === COMMA && stack.canShift(ValueComma)) return input.acceptToken(ValueComma, 1)
      if (next === DOT && input.peek(1) === DOT && stack.canShift(RangeDots))
        return input.acceptToken(RangeDots, 2)
      // `name(` starts an operator written as a function: `starts_with(`.
      if (isIdentifierStart(next) && stack.canShift(CallOpen)) {
        let i = 1
        while (isIdentifier(input.peek(i)) && input.peek(i) !== DOT) i++
        if (input.peek(i) === OPEN) return input.acceptToken(CallOpen, i + 1)
      }
      if (stack.canShift(Sigil)) {
        for (const sigil of sigils) {
          if ([...sigil].every((char, i) => input.peek(i) === char.charCodeAt(0)))
            return input.acceptToken(Sigil, sigil.length)
        }
      }
      if (stack.canShift(ValueString)) {
        const length = stringLength(input)
        if (length) return input.acceptToken(ValueString, length)
      }
      if (next === HASH && input.peek(1) === OPEN && stack.canShift(ValuePickOpen))
        return input.acceptToken(ValuePickOpen, 2)
      if (next === HASH && stack.canShift(RefValue)) {
        let i = 1
        while (!endsValue(input.peek(i)) && !(input.peek(i) === DOT && input.peek(i + 1) === DOT))
          i++
        return input.acceptToken(RefValue, i)
      }
      if (stack.canShift(Bare) && !endsValue(next)) {
        let i = 0
        while (!endsValue(input.peek(i)) && !(input.peek(i) === DOT && input.peek(i + 1) === DOT))
          i++
        if (i) return input.acceptToken(Bare, i)
      }
    }

    // At the start of an element.
    if (stack.canShift(StringToken)) {
      const length = stringLength(input)
      if (length) return input.acceptToken(StringToken, length)
    }
    if (endsWord(next)) return
    if (next === MINUS && stack.canShift(Minus)) {
      const after = input.peek(1)
      if (after < 0 || !(isSpace(after) || after === CLOSE)) return input.acceptToken(Minus, 1)
    }
    if (next === HASH && input.peek(1) === OPEN && stack.canShift(PickOpen))
      return input.acceptToken(PickOpen, 2)
    if (next === HASH && stack.canShift(ItemRef)) {
      let i = 1
      while (!endsWord(input.peek(i))) i++
      return input.acceptToken(ItemRef, i)
    }
    if (isIdentifierStart(next) && stack.canShift(Key)) {
      let i = 1
      while (isIdentifier(input.peek(i))) i++
      if (input.peek(i) === COLON) return input.acceptToken(Key, i)
    }
    if (
      next === 79 && // O
      input.peek(1) === 82 && // R
      endsWord(input.peek(2)) &&
      stack.canShift(Or)
    )
      return input.acceptToken(Or, 2)
    if (stack.canShift(Word)) {
      let i = 0
      while (!endsWord(input.peek(i))) i++
      if (i) input.acceptToken(Word, i)
    }
  },
  { contextual: false }
)
