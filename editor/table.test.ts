import { assert, test } from 'orca/testing'
import { applyRowEdits, parseDelimited } from './csv'
import { cellWith, changedCells, lineOf, numericColumns, toCsv, toMarkdown, toTsv, viewOrder } from './table'

const rows = [
  ['이름', '금액', '메모'],
  ['김개발', '15000', 'a'],
  ['박규칙', '8000', 'B'],
  ['이난희', '120000', 'b'],
  ['Kim', '900', '']
]

test('filters body rows by any cell, ignoring case, and keeps the header out', () => {
  assert.deepEqual(viewOrder(rows, 'b', null), [2, 3])
  assert.deepEqual(viewOrder(rows, '규칙', null), [2])
  assert.deepEqual(viewOrder(rows, '', null), [1, 2, 3, 4])
  assert.deepEqual(viewOrder(rows, '없음', null), [])
})

test('sorts numbers as numbers and text naturally, without touching the rows', () => {
  assert.deepEqual(viewOrder(rows, '', { col: 1, dir: 'asc' }), [4, 2, 1, 3])
  assert.deepEqual(viewOrder(rows, '', { col: 1, dir: 'desc' }), [3, 1, 2, 4])
  assert.deepEqual(rows[1], ['김개발', '15000', 'a'])
})

test('an edit made in a sorted, filtered view lands on the original row', () => {
  const text = 'h1,h2\nz,1\na,2\nm,3\n'
  const { rows: parsed, spans } = parseDelimited(text, ',')
  const order = viewOrder(parsed, '', { col: 0, dir: 'asc' }) // a, m, z → rows 2, 3, 1
  const firstShown = order[0]
  const edits = new Map([[firstShown, ['a', '20']]])
  assert.equal(applyRowEdits(text, 0, spans, edits, ','), 'h1,h2\nz,1\na,20\nm,3\n')
})

test('copies rows as TSV, Markdown and CSV', () => {
  const pick = [rows[0], ['a\tb', 'x|y', 'say "hi"']]
  assert.equal(toTsv(pick), '이름\t금액\t메모\na b\tx|y\tsay "hi"')
  assert.equal(toMarkdown(pick), '| 이름 | 금액 | 메모 |\n| --- | --- | --- |\n| a\tb | x\\|y | say "hi" |')
  assert.equal(toCsv(pick), '이름,금액,메모\r\na\tb,x|y,"say ""hi"""')
})

test('names the line a character first appears on', () => {
  assert.equal(lineOf('a\nb😀\nc', '😀'), 2)
  assert.equal(lineOf('😀', '😀'), 1)
  assert.equal(lineOf('abc', '😀'), 0)
})

test('searches and sorts by the edited value when a row getter supplies edits', () => {
  const edits = new Map([[1, ['김개발', '5', 'New']]])
  const get = (r: number) => edits.get(r) ?? rows[r]
  assert.deepEqual(viewOrder(rows, 'new', null, get), [1])
  assert.deepEqual(viewOrder(rows, '', { col: 1, dir: 'asc' }, get), [1, 4, 2, 3])
})

test('escapes backslashes before pipes in Markdown and quotes TSV cells that start with a quote', () => {
  assert.equal(toMarkdown([['h'], ['a\\|b']]), '| h |\n| --- |\n| a\\\\\\|b |')
  assert.equal(toTsv([['"quoted" start', 'x']]), '"""quoted"" start"\tx')
})

test('sorts signed numbers and thousands separators as numbers', () => {
  const nums = [['v'], ['-5'], ['3'], ['15,000'], ['-20'], ['abc'], ['900']]
  assert.deepEqual(viewOrder(nums, '', { col: 0, dir: 'asc' }).map((r) => nums[r][0]), ['-20', '-5', '3', '900', '15,000', 'abc'])
})

test('finds numeric columns, ignoring empty cells and needing at least one number', () => {
  const body = [['1,200', 'a', '', '-3.5'], ['8', 'b', '', '']]
  assert.deepEqual(numericColumns(body, 4), [0, 3])
  assert.deepEqual(numericColumns([['1', 'x1']], 2), [0])
})

test('locates the first edited cell holding a character, by row then column', () => {
  const edits = new Map([[5, ['a', '😀']], [2, ['b', 'c', 'x😀']]])
  assert.deepEqual(cellWith(edits, '😀'), { row: 2, col: 2 })
  assert.equal(cellWith(edits, 'z'), null)
})

test('counts only cells that differ from the file', () => {
  const edits = new Map([[1, ['김개발', '99', 'a']], [2, ['박규칙', '8000', 'B']]])
  assert.equal(changedCells(edits, rows), 1)
})
