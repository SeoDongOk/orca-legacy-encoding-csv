import { serializeRow } from './csv'

export type Sort = { col: number; dir: 'asc' | 'desc' } | null

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const NUMBER = /^[+-]?\d{1,3}(,\d{3})*(\.\d+)?$|^[+-]?\d+(\.\d+)?$/

/** Numbers (signed, with or without thousands separators as Excel shows money) compare as numbers
 *  and come before text; everything else compares naturally ("item 2" before "item 10"). */
function compareCells(a: string, b: string): number {
  const x = a.trim()
  const y = b.trim()
  const xn = NUMBER.test(x)
  const yn = NUMBER.test(y)
  if (xn && yn) return Number(x.replace(/,/g, '')) - Number(y.replace(/,/g, ''))
  if (xn !== yn) return xn ? -1 : 1
  return collator.compare(x, y)
}

/** Which body rows to show, in what order: rows whose cells contain `query` (case ignored), sorted by
 *  one column. Returns original row indexes (the header, row 0, is never included), so edits keep
 *  pointing at the row in the file whatever the view shows. */
export function viewOrder(
  rows: string[][],
  query: string,
  sort: Sort,
  row: (r: number) => string[] = (r) => rows[r] // the person's edits, so the view matches what is saved
): number[] {
  const q = query.trim().toLocaleLowerCase()
  const order: number[] = []
  for (let r = 1; r < rows.length; r++) {
    if (!q || row(r).some((cell) => cell.toLocaleLowerCase().includes(q))) order.push(r)
  }
  if (sort) {
    const sign = sort.dir === 'asc' ? 1 : -1
    // Array.prototype.sort is stable, so equal values keep file order.
    order.sort((a, b) => sign * compareCells(row(a)[sort.col] ?? '', row(b)[sort.col] ?? ''))
  }
  return order
}

/** Tab-separated, as spreadsheets paste it; tabs and line breaks inside a cell become spaces, and a
 *  cell that starts with a quote is quoted (a spreadsheet would otherwise read it as a quoted field). */
export function toTsv(rows: string[][]): string {
  const cell = (value: string) => {
    const flat = value.replace(/[\t\r\n]+/g, ' ')
    return flat.startsWith('"') ? `"${flat.replace(/"/g, '""')}"` : flat
  }
  return rows.map((row) => row.map(cell).join('\t')).join('\n')
}

/** A Markdown table: the first row is the header; `|` is escaped and line breaks become <br>. */
export function toMarkdown(rows: string[][]): string {
  const width = Math.max(1, ...rows.map((row) => row.length))
  const line = (row: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => (row[i] ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n|\r/g, '<br>')).join(' | ')} |`
  const [head = [], ...body] = rows
  return [line(head), `| ${Array(width).fill('---').join(' | ')} |`, ...body.map(line)].join('\n')
}

/** RFC 4180 CSV with CRLF, as Excel writes it. */
export function toCsv(rows: string[][]): string {
  return rows.map((row) => serializeRow(row, ',')).join('\r\n')
}

/** The 1-based line `ch` first appears on, or 0 when it does not. */
export function lineOf(text: string, ch: string): number {
  const at = text.indexOf(ch)
  if (at < 0) return 0
  let line = 1
  for (let i = 0; i < at; i++) if (text.charCodeAt(i) === 10) line++
  return line
}

/** Columns whose non-empty cells are all numbers (as `compareCells` reads them), to align right. */
export function numericColumns(rows: string[][], width: number): number[] {
  const out: number[] = []
  for (let c = 0; c < width; c++) {
    let any = false
    let all = true
    for (const row of rows) {
      const value = (row[c] ?? '').trim()
      if (!value) continue
      any = true
      if (!NUMBER.test(value)) {
        all = false
        break
      }
    }
    if (any && all) out.push(c)
  }
  return out
}

/** The first edited cell, by row then column, that holds `ch`; only edits can bring in a character
 *  the original encoding cannot hold. */
export function cellWith(edits: Map<number, string[]>, ch: string): { row: number; col: number } | null {
  for (const row of [...edits.keys()].sort((a, b) => a - b)) {
    const col = edits.get(row)!.findIndex((cell) => cell.includes(ch))
    if (col >= 0) return { row, col }
  }
  return null
}

/** How many cells differ from the file: an edit typed back to the original value does not count. */
export function changedCells(edits: Map<number, string[]>, rows: string[][]): number {
  let n = 0
  for (const [r, cells] of edits) cells.forEach((cell, c) => (n += cell !== (rows[r]?.[c] ?? '') ? 1 : 0))
  return n
}
