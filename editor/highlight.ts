// Where a search matches inside a cell, for highlighting it.

/** Start offsets of `query` in `text`, case ignored as the search filter ignores it; at most `limit`.
 *  None when lower-casing changes the text's length (offsets would point at the wrong characters). */
export function matchesIn(text: string, query: string, limit: number): number[] {
  const q = query.trim().toLocaleLowerCase()
  const lower = text.toLocaleLowerCase()
  if (!q || lower.length !== text.length) return []
  const out: number[] = []
  for (let at = lower.indexOf(q); at >= 0 && out.length < limit; at = lower.indexOf(q, at + q.length)) out.push(at)
  return out
}
