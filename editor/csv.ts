/** `spans[i]` is where row i sits in the text: start, and end before its line break. */
export type Parsed = { rows: string[][]; spans: [number, number][]; truncated: boolean }

/** RFC 4180 rows: quoted fields may hold the delimiter, `""` and newlines; CRLF, LF and a lone CR
 *  (old Mac Excel) end a row. Stops after `maxRows` so a huge file never builds every row. */
export function parseDelimited(text: string, delimiter: string, maxRows = Infinity): Parsed {
  const rows: string[][] = []
  const spans: [number, number][] = []
  let rowStart = 0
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
  const endRow = (end: number) => {
    endField()
    rows.push(row)
    spans.push([rowStart, end])
    row = []
  }
  while (i < text.length) {
    if (rows.length >= maxRows) {
      return { rows, spans, truncated: true }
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
      endRow(i)
      if (ch === '\r' && text[i + 1] === '\n') i += 1
      rowStart = i + 1
    } else {
      field += ch
    }
    i += 1
  }
  // A final newline ends the last row; anything after it (even empty or `""` cells) is one more row.
  if (field !== '' || wasQuoted || row.length > 0) {
    endRow(text.length)
  }
  const truncated = rows.length > maxRows
  return truncated ? { rows: rows.slice(0, maxRows), spans: spans.slice(0, maxRows), truncated } : { rows, spans, truncated }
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

/** The line ending a text uses: CRLF, LF or a lone CR (old Mac), LF when it has none, and null when
 *  it mixes them (a textarea turns every one into LF, so a mixed file cannot be written back). */
export function lineEnding(text: string): '\r\n' | '\n' | '\r' | null {
  const crlf = (text.match(/\r\n/g) ?? []).length
  const lf = (text.match(/\n/g) ?? []).length - crlf
  const cr = (text.match(/\r/g) ?? []).length - crlf
  const kinds = [crlf > 0, lf > 0, cr > 0].filter(Boolean).length
  if (kinds > 1) return null
  return crlf > 0 ? '\r\n' : cr > 0 ? '\r' : '\n'
}

/** Text from a textarea (always LF) with the file's own line ending put back. */
export function withLineEnding(text: string, eol: string): string {
  return eol === '\n' ? text : text.replace(/\n/g, eol)
}

/** One row as CSV: a cell is quoted only when it holds the delimiter, a quote or a line break. */
export function serializeRow(cells: string[], delimiter: string): string {
  return cells
    .map((cell) => (cell.includes(delimiter) || /["\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell))
    .join(delimiter)
}

/** The text with edited rows rewritten and every other character (rows, quotes, line breaks, a
 *  `sep=` line) left as it was. `offset` is where the parsed text starts (after a `sep=` line). */
export function applyRowEdits(
  text: string,
  offset: number,
  spans: [number, number][],
  edits: Map<number, string[]>,
  delimiter: string
): string {
  let out = text
  // Last row first, so earlier spans stay valid while the text changes length.
  for (const row of [...edits.keys()].sort((a, b) => b - a)) {
    const span = spans[row]
    if (!span) continue
    out = out.slice(0, offset + span[0]) + serializeRow(edits.get(row)!, delimiter) + out.slice(offset + span[1])
  }
  return out
}
