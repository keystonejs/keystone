// Quoted text has no escapes. `"…"` ends at the next `"`; to contain `"`, text
// is quoted Swift-style with `#`s, and ends only at a `"` followed by as many:
// `#"say "hi""#`, `##"a "# b"##`.

const HASH = 35,
  QUOTE = 34

export type StringParts = {
  hashes: number
  // The text between the delimiters.
  contentFrom: number
  contentTo: number
  to: number
  closed: boolean
}

// The string starting at `from` (its `#`s, then `"`). An unclosed string runs
// to the end of the input.
export function readString(peek: (i: number) => number, from: number): StringParts | undefined {
  let hashes = 0
  while (peek(from + hashes) === HASH) hashes++
  if (peek(from + hashes) !== QUOTE) return
  const contentFrom = from + hashes + 1
  for (let i = contentFrom; ; i++) {
    const c = peek(i)
    if (c < 0) return { hashes, contentFrom, contentTo: i, to: i, closed: false }
    if (c !== QUOTE) continue
    let n = 0
    while (n < hashes && peek(i + 1 + n) === HASH) n++
    if (n === hashes) return { hashes, contentFrom, contentTo: i, to: i + 1 + hashes, closed: true }
  }
}

export function stringParts(source: string, from = 0) {
  return readString(i => (i < source.length ? source.charCodeAt(i) : -1), from)
}

// The text of a quoted string token.
export function stringValue(raw: string) {
  const parts = stringParts(raw)
  return parts ? raw.slice(parts.contentFrom, parts.contentTo) : raw
}

// The fewest `#`s that quote this text.
export function hashesFor(text: string) {
  let hashes = 0
  for (const match of text.matchAll(/"(#*)/g)) hashes = Math.max(hashes, match[1].length + 1)
  return hashes
}

export function quote(text: string, hashes = hashesFor(text)) {
  const delimiter = '#'.repeat(hashes)
  return `${delimiter}"${text}"${delimiter}`
}
