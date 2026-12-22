// Undo and redo of table cell edits, one finished cell at a time.

export type Change = { row: number; col: number; before: string; after: string }
export type History = { undo: Change[]; redo: Change[] }

// ponytail: keeps the last 500 cell edits per file; a longer history if people ask for it.
const MAX_HISTORY = 500

/** Sets one cell's edited value. A row typed back to the file's own values leaves `edits`, so a file
 *  whose edits are all undone is unlocked again (encoding and separator can change). */
export function setCell(edits: Map<number, string[]>, rows: string[][], row: number, col: number, value: string): void {
  const original = rows[row] ?? []
  const cells = [...(edits.get(row) ?? original)]
  cells[col] = value
  const same = cells.length === original.length && cells.every((cell, i) => cell === original[i])
  if (same) edits.delete(row)
  else edits.set(row, cells)
}

/** A finished cell edit; a new edit drops what could be redone. */
export function record(history: History, change: Change): void {
  if (change.before === change.after) return
  history.undo.push(change)
  if (history.undo.length > MAX_HISTORY) history.undo.shift()
  history.redo.length = 0
}

/** Undoes (or with `redo`, redoes) the last cell edit; returns it, or null when there is none. An entry
 *  that no longer fits the table (outside it, or the cell holds something else) clears the history
 *  instead of writing into the wrong cell. */
export function step(history: History, edits: Map<number, string[]>, rows: string[][], redo = false): Change | null {
  const change = (redo ? history.redo : history.undo).pop()
  if (!change) return null
  const { row, col } = change
  const current = row >= 0 && col >= 0 && col < (rows[row]?.length ?? 0) ? (edits.get(row) ?? rows[row])[col] : undefined
  if (current !== (redo ? change.before : change.after)) {
    history.undo.length = 0
    history.redo.length = 0
    return null
  }
  setCell(edits, rows, change.row, change.col, redo ? change.after : change.before)
  ;(redo ? history.undo : history.redo).push(change)
  return change
}
