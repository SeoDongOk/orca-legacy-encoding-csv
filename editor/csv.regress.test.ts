import { assert, test } from 'orca/testing'
import { detectDelimiter, parseDelimited } from './csv'

test('a lone CR ends a row, as in old Mac CSV', () => {
  assert.deepEqual(parseDelimited('a,b\rc,d\r', ',').rows, [
    ['a', 'b'],
    ['c', 'd']
  ])
})

test('an explicitly quoted empty cell still counts as a row', () => {
  assert.deepEqual(parseDelimited('""', ',').rows, [['']])
})

test('stops after maxRows and says the file was cut', () => {
  const parsed = parseDelimited('h\n1\n2\n3\n', ',', 2)
  assert.deepEqual(parsed.rows, [['h'], ['1']])
  assert.equal(parsed.truncated, true)
  assert.equal(parseDelimited('h\n1\n', ',', 2).truncated, false)
})

test('picks the delimiter from a sep= line, else the most common one in the first line', () => {
  assert.deepEqual(detectDelimiter('sep=;\na;b\n', 'csv'), { delimiter: ';', skip: 6 })
  assert.deepEqual(detectDelimiter('Имя;Сумма;Отдел\nИван;1,5;Продажи\n', 'csv'), { delimiter: ';', skip: 0 })
  assert.deepEqual(detectDelimiter('"a;b",c\n', 'csv'), { delimiter: ',', skip: 0 })
  assert.deepEqual(detectDelimiter('a\tb\n', 'tsv'), { delimiter: '\t', skip: 0 })
})
