const marker = /^\s*\/\/\s*docs:(start|end|highlight)\s*$/

type Hover = { line: number; character: number; length: number; text: string }

export function extractSnippet(source: string, example: string, hovers: Hover[] = []) {
  const lines = source.split(/\r?\n/)
  const markers = lines.map(line => marker.exec(line)?.[1])
  const start = markers.indexOf('start')
  const end = markers.indexOf('end')
  if (
    (start !== -1 || end !== -1) &&
    (start === -1 ||
      start >= end ||
      start !== markers.lastIndexOf('start') ||
      end !== markers.lastIndexOf('end'))
  ) {
    throw new Error(`${example} schema.ts: use one docs:start followed by one docs:end`)
  }

  const displayed: string[] = []
  const highlights: number[] = []
  const visibleHovers: Hover[] = []
  let highlight = false
  for (let i = start + 1; i < (end === -1 ? lines.length : end); i++) {
    if (markers[i] === 'highlight') {
      highlight = true
      continue
    }
    const line = lines[i]
    if (line.trim() && highlight) {
      highlights.push(displayed.length + 1)
      highlight = false
    }
    if (displayed.length || line.trim()) {
      visibleHovers.push(
        ...hovers
          .filter(hover => hover.line === i)
          .map(hover => ({
            ...hover,
            line: displayed.length,
          }))
      )
      displayed.push(line)
    }
  }
  if (highlight)
    throw new Error(`${example} schema.ts: docs:highlight needs a following line of code`)
  return { source: displayed.join('\n').trimEnd(), highlights, hovers: visibleHovers }
}
