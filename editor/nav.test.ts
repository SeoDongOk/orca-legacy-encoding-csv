import { assert, test } from 'orca/testing'
import { moveFrom } from './nav'

const widths = [3, 3, 2, 3]
const width = (r: number) => widths[r]

test('Tab goes right, then to the first cell of the next row, and stops after the last cell', () => {
  assert.deepEqual(moveFrom({ row: 0, col: 1 }, 'next', 4, width), { row: 0, col: 2 })
  assert.deepEqual(moveFrom({ row: 0, col: 2 }, 'next', 4, width), { row: 1, col: 0 })
  assert.equal(moveFrom({ row: 3, col: 2 }, 'next', 4, width), null)
})

test('Shift+Tab goes left, then to the last cell of the row above', () => {
  assert.deepEqual(moveFrom({ row: 3, col: 0 }, 'previous', 4, width), { row: 2, col: 1 })
  assert.equal(moveFrom({ row: 0, col: 0 }, 'previous', 4, width), null)
})

test('Enter goes down the same column, kept inside a shorter row', () => {
  assert.deepEqual(moveFrom({ row: 0, col: 1 }, 'down', 4, width), { row: 1, col: 1 })
  assert.deepEqual(moveFrom({ row: 1, col: 2 }, 'down', 4, width), { row: 2, col: 1 })
  assert.equal(moveFrom({ row: 3, col: 0 }, 'down', 4, width), null)
})
