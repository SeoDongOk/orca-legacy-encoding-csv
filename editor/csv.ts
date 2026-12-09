export type Parsed = { rows: string[][]; truncated: boolean }

/** RFC 4180 rows: quoted fields may hold the delimiter, `""` and newlines; CRLF, LF and a lone CR
 *  (old Mac Excel) end a row. Stops after `maxRows` so a huge file never builds every row. */
export function parseDelimited(text: string, delimiter: string, maxRows = Infinity): Parsed {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let wasQuoted = false
  let i = 0
  const endField = () => {
    row.push(field)
    field = ''
    wasQuoted = false
  }
  const endRow = () => {
    endField()
    rows.push(row)
    row = []
  }
  while (i < text.length) {
    if (rows.length >= maxRows) {
      return { rows, truncated: true }
    }
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"'
        i += 2
        continue
      }
      if (ch === '"') quoted = false
      else field += ch
      i += 1
      continue
    }
    if (ch === '"' && field === '') {
      quoted = true
      wasQuoted = true
    } else if (ch === delimiter) {
      endField()
    } else if (ch === '\n' || ch === '\r') {
      endRow()
      if (ch === '\r' && text[i + 1] === '\n') i += 1
    } else {
      field += ch
    }
    i += 1
  }
  // A final newline ends the last row; anything after it (even empty or `""` cells) is one more row.
  if (field !== '' || wasQuoted || row.length > 0) {
    endRow()
  }
  const truncated = rows.length > maxRows
  return { rows: truncated ? rows.slice(0, maxRows) : rows, truncated }
}

const CANDIDATES = [',', ';', '\t'] as const

/** Excel writes `sep=;` as the first line when asked; otherwise the separator follows the regional
 *  list separator (`;` in much of Europe and Russia). Pick the most frequent one outside quotes in
 *  the first line, `,` on a tie, and tab for `.tsv`. `skip` is the length of a `sep=` line. */
export function detectDelimiter(text: string, fileType: string): { delimiter: string; skip: number } {
  const sep = /^sep=(.)\r?\n/.exec(text)
  if (sep) return { delimiter: sep[1], skip: sep[0].length }
  if (fileType === 'tsv') return { delimiter: '\t', skip: 0 }
  const counts = new Map<string, number>(CANDIDATES.map((c) => [c, 0]))
  let quoted = false
  for (const ch of text) {
    if (ch === '"') quoted = !quoted
    else if (!quoted && (ch === '\n' || ch === '\r')) break
    else if (!quoted && counts.has(ch)) counts.set(ch, counts.get(ch)! + 1)
  }
  let best = ','
  for (const c of CANDIDATES) if (counts.get(c)! > counts.get(best)!) best = c
  return { delimiter: best, skip: 0 }
}
