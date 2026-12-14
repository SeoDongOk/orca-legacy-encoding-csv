import { assert, test } from 'orca/testing'
import { applyRowEdits, lineEnding, parseDelimited, serializeRow, withLineEnding } from './csv'

test('records where each row sits in the text', () => {
  const text = 'a,b\r\n"x\ny",2\nlast,3'
  const { rows, spans } = parseDelimited(text, ',')
  assert.equal(rows.length, 3)
  assert.deepEqual(spans.map(([s, e]) => text.slice(s, e)), ['a,b', '"x\ny",2', 'last,3'])
})

test('quotes a cell only when it holds the delimiter, a quote or a line break', () => {
  assert.equal(serializeRow(['plain', 'a,b', 'say "hi"', 'two\nlines', ''], ','), 'plain,"a,b","say ""hi""","two\nlines",')
  assert.equal(serializeRow(['a;b', 'c,d'], ';'), '"a;b";c,d')
})

test('rewrites only edited rows and keeps every other byte, line ending and quote as it was', () => {
  const text = 'sep=;\r\n이름;"메모"\r\n김개발;"따옴표 ""그대로"""\r\n박규칙;old\r\n'
  const skip = 'sep=;\r\n'.length
  const { spans } = parseDelimited(text.slice(skip), ';')
  const edited = applyRowEdits(text, skip, spans, new Map([[2, ['박규칙', 'new; with semicolon']]]), ';')
  assert.equal(edited, 'sep=;\r\n이름;"메모"\r\n김개발;"따옴표 ""그대로"""\r\n박규칙;"new; with semicolon"\r\n')
})

test('changes nothing when there are no edits', () => {
  const text = 'a,"b"\n1,2'
  const { spans } = parseDelimited(text, ',')
  assert.equal(applyRowEdits(text, 0, spans, new Map(), ','), text)
})

test('finds the line ending a text file uses, or null when it mixes them', () => {
  assert.equal(lineEnding('a\r\nb\r\n'), '\r\n')
  assert.equal(lineEnding('a\nb'), '\n')
  assert.equal(lineEnding('a\rb\r'), '\r')
  assert.equal(lineEnding('no break'), '\n')
  assert.equal(lineEnding('a\r\nb\nc'), null)
})

test('puts the file line ending back on text a textarea normalized to LF', () => {
  assert.equal(withLineEnding('a\nb\n', '\r\n'), 'a\r\nb\r\n')
  assert.equal(withLineEnding('a\nb', '\r'), 'a\rb')
  assert.equal(withLineEnding('a\nb', '\n'), 'a\nb')
})
