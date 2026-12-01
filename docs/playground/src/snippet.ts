const marker = /^\s*\/\/\s*docs:(start|end|highlight|collapse-start|collapse-end)\s*$/

export function extractSnippet(source: string, example: string) {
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
    throw new Error(`${example}: use one docs:start followed by one docs:end`)
  }

  const displayed: string[] = []
  const highlights: number[] = []
  const collapses: string[] = []
  let collapseStart: number | undefined
  let highlight = false
  for (let i = start + 1; i < (end === -1 ? lines.length : end); i++) {
    if (markers[i] === 'highlight') {
      highlight = true
      continue
    }
    if (markers[i] === 'collapse-start') {
      if (collapseStart !== undefined) throw new Error(`${example}: collapse regions cannot nest`)
      collapseStart = displayed.length + 1
      continue
    }
    if (markers[i] === 'collapse-end') {
      if (collapseStart === undefined || collapseStart > displayed.length) {
        throw new Error(`${example}: docs:collapse-end needs a non-empty collapse region`)
      }
      collapses.push(`${collapseStart}-${displayed.length}`)
      collapseStart = undefined
      continue
    }
    const line = lines[i]
    if (line.trim() && highlight) {
      highlights.push(displayed.length + 1)
      highlight = false
    }
    if (displayed.length || line.trim()) displayed.push(line)
  }
  if (highlight) throw new Error(`${example}: docs:highlight needs a following line of code`)
  if (collapseStart !== undefined) throw new Error(`${example}: missing docs:collapse-end`)
  return { source: displayed.join('\n').trimEnd(), highlights, collapses }
}
