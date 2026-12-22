// Keyboard moves between table cells in edit mode, as a spreadsheet does.

export type Cell = { row: number; col: number }
export type Move = 'next' | 'previous' | 'down'

/** Where Tab (`next`), Shift+Tab (`previous`) or Enter (`down`) goes from `at`, in the rows as shown
 *  (header first); `width(r)` is how many cells row `r` has. Null at the edge of the table. */
export function moveFrom(at: Cell, move: Move, rowCount: number, width: (row: number) => number): Cell | null {
  if (move === 'down') {
    const row = at.row + 1
    return row < rowCount ? { row, col: Math.min(at.col, Math.max(width(row) - 1, 0)) } : null
  }
  if (move === 'next') {
    if (at.col + 1 < width(at.row)) return { row: at.row, col: at.col + 1 }
    for (let row = at.row + 1; row < rowCount; row++) if (width(row) > 0) return { row, col: 0 }
    return null
  }
  if (at.col > 0) return { row: at.row, col: at.col - 1 }
  for (let row = at.row - 1; row >= 0; row--) if (width(row) > 0) return { row, col: width(row) - 1 }
  return null
}
