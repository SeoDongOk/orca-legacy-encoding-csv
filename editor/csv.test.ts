import { assert, test } from 'orca/testing'
import { parseDelimited } from './csv'

test('splits plain rows and drops the final empty line', () => {
  assert.deepEqual(parseDelimited('a,b\n1,2\n', ',').rows, [
    ['a', 'b'],
    ['1', '2']
  ])
})

test('handles quotes, escaped quotes, commas and newlines inside quotes, and CRLF', () => {
  const text = '이름,메모\r\n"김, 개발","그는 ""좋다""라고\n말했다"\r\n'
  assert.deepEqual(parseDelimited(text, ',').rows, [
    ['이름', '메모'],
    ['김, 개발', '그는 "좋다"라고\n말했다']
  ])
})

test('keeps empty cells and a last row without a newline', () => {
  assert.deepEqual(parseDelimited('a,,c\n,,', ',').rows, [
    ['a', '', 'c'],
    ['', '', '']
  ])
})

test('splits TSV on tabs', () => {
  assert.deepEqual(parseDelimited('a\tb,c\n', '\t').rows, [['a', 'b,c']])
})
