import { assert, test } from 'orca/testing'
import { record, setCell, step, type History } from './undo'

const rows = [
  ['이름', '금액'],
  ['김', '100']
]

test('undo puts the cell back and redo replays it', () => {
  const edits = new Map<number, string[]>()
  const history: History = { undo: [], redo: [] }
  setCell(edits, rows, 1, 1, '200')
  record(history, { row: 1, col: 1, before: '100', after: '200' })
  setCell(edits, rows, 1, 0, '박')
  record(history, { row: 1, col: 0, before: '김', after: '박' })

  assert.deepEqual(step(history, edits, rows), { row: 1, col: 0, before: '김', after: '박' })
  assert.deepEqual(edits.get(1), ['김', '200'])
  assert.deepEqual(step(history, edits, rows, true)?.after, '박')
  assert.deepEqual(edits.get(1), ['박', '200'])
})

test('a row undone back to the file leaves the edits, unlocking the encoding', () => {
  const edits = new Map<number, string[]>()
  const history: History = { undo: [], redo: [] }
  setCell(edits, rows, 1, 1, '200')
  record(history, { row: 1, col: 1, before: '100', after: '200' })
  step(history, edits, rows)
  assert.equal(edits.size, 0)
})

test('a new edit clears redo, an unchanged cell records nothing, and empty history does nothing', () => {
  const edits = new Map<number, string[]>()
  const history: History = { undo: [], redo: [{ row: 1, col: 0, before: '김', after: '이' }] }
  record(history, { row: 1, col: 0, before: '김', after: '김' })
  assert.equal(history.redo.length, 1)
  record(history, { row: 1, col: 1, before: '100', after: '1' })
  assert.equal(history.redo.length, 0)
  assert.equal(step({ undo: [], redo: [] }, edits, rows), null)
})

test('an entry that no longer matches the cell clears history instead of writing into the wrong cell', () => {
  const edits = new Map<number, string[]>()
  const history: History = { undo: [{ row: 1, col: 1, before: '100', after: '200' }], redo: [] }
  assert.equal(step(history, edits, rows), null) // the cell holds 100, not 200 (file re-read)
  assert.equal(edits.size, 0)
  assert.equal(history.undo.length, 0)
  const outside: History = { undo: [{ row: 9, col: 1e9, before: 'x', after: '' }], redo: [] }
  assert.equal(step(outside, edits, rows), null)
  assert.equal(edits.size, 0)
})
