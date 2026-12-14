import { assert, test } from 'orca/testing'
import { uiLabels } from './locale'

test('localizes technical menu labels for Korean Orca', () => {
  const labels = uiLabels('ko-KR')
  assert.equal(labels.language, 'ko')
  assert.deepEqual(labels.delimiters, { ',': ', (쉼표)', ';': '; (세미콜론)', '\t': '탭' })
  assert.equal(labels.encodings.shift_jis, 'Shift_JIS / CP932 (일본어)')
  assert.equal(labels.encodings.gb18030, 'GB18030 / GBK (중국어 간체)')
  assert.equal(labels.encodings['windows-1252'], 'Windows-1252 (서유럽)')
})

test('falls back to English technical menu labels for unsupported locales', () => {
  const labels = uiLabels('ja-JP')
  assert.equal(labels.language, 'en')
  assert.deepEqual(labels.delimiters, { ',': ', (comma)', ';': '; (semicolon)', '\t': 'Tab' })
  assert.equal(labels.encodings.shift_jis, 'Shift_JIS / CP932 (Japanese)')
  assert.equal(labels.encodings.big5, 'Big5 (Traditional Chinese)')
})
