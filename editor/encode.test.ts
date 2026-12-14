import { assert, test } from 'orca/testing'
import { decodeBytes, type Encoding } from './decode'
import { createEncoder, encodeForSave } from './encode'

const hex = (h: string) => new Uint8Array(h.match(/../g)!.map((b) => parseInt(b, 16)))
const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')

// Python codecs bytes. CP949 here stays inside KS X 1001: Node's decoder lacks CP949's extension
// Hangul (똠, 뷁), which only Orca's Chromium frame can check.
const ROUND_TRIP: [Encoding, string, string][] = [
  ['shift_jis', '名前,メモ\nｶﾀｶﾅ,テスト\n', '96bc914f2c838183820ab6c0b6c52c8365835883670a'],
  ['big5', '名稱,備註\n張偉,測試資料\n', 'a657bad92cb3c6b5f90ab169b0b62cb4fab8d5b8eaaec60a'],
  ['gb18030', '名称,备注\n张伟,测试数据\n', 'c3fbb3c62cb1b8d7a20ad5c5ceb02cb2e2cad4cafdbedd0a'],
  ['windows-1251', 'Имя,Город\nИван,Москва\n', 'c8ecff2cc3eef0eee40ac8e2e0ed2ccceef1eae2e00a'],
  ['windows-1252', 'Nom,Ville\nÉric,Orléans €\n', '4e6f6d2c56696c6c650ac97269632c4f726ce9616e7320800a'],
  ['euc-kr', '이름,금액\n김개발,15000 ㈜ ㎡\n', 'c0ccb8a72cb1ddbed70ab1e8b0b3b9df2c313530303020a2df20a7b30a']
]

test('encodes text back to the exact bytes each code page uses', () => {
  for (const [encoding, text, bytes] of ROUND_TRIP) {
    const out = createEncoder(encoding).encode(text)
    assert.deepEqual(out.unencodable, [], encoding)
    assert.equal(toHex(out.bytes), bytes, encoding)
  }
})

test('lists the characters a code page cannot hold, once each', () => {
  const out = createEncoder('euc-kr').encode('김개발 😀 ᄀ 😀')
  assert.deepEqual(out.unencodable, ['😀', 'ᄀ'])
  assert.deepEqual(createEncoder('windows-1252').encode('Éric 김').unencodable, ['김'])
  assert.deepEqual(createEncoder('utf-8').encode('김 😀').unencodable, [])
})

test('encodes UTF-16 with surrogate pairs and keeps a BOM the original had', () => {
  const original = new Uint8Array([0xff, 0xfe, 0x5c, 0xd5])
  const save = encodeForSave('한😀', 'utf-16le', original)
  assert.equal(save.ok, true)
  assert.equal(toHex(save.bytes!), 'fffe5cd53dd800de')
  assert.equal(decodeBytes(save.bytes!, 'utf-16le'), '한😀')
})

test('keeps a UTF-8 BOM only when the original had one', () => {
  const withBom = encodeForSave('a,b\n', 'utf-8', new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))
  const without = encodeForSave('a,b\n', 'utf-8', new Uint8Array([0x61]))
  assert.equal(toHex(withBom.bytes!), 'efbbbf612c620a')
  assert.equal(toHex(without.bytes!), '612c620a')
})

test('refuses to save when a character cannot be encoded, and says which', () => {
  const save = encodeForSave('김개발 😀', 'euc-kr', hex('b1e8'))
  assert.equal(save.ok, false)
  assert.equal(save.bytes, undefined)
  assert.deepEqual(save.unencodable, ['😀'])
})

test('refuses to save in the original encoding when the original had unreadable bytes', () => {
  // 0xFF is not valid in Shift_JIS: the decoded text holds U+FFFD, which no legacy page can write.
  const save = encodeForSave('a�b', 'shift_jis', new Uint8Array([0x61, 0xff, 0x62]))
  assert.equal(save.ok, false)
  assert.deepEqual(save.unencodable, ['�'])
})

test('picks the byte pair other tools expect where a code page has duplicates (WHATWG encoder rules)', () => {
  // Big5: 十 and 卅 have an A2xx duplicate; the standard codes are A451 and A4CA.
  assert.equal(toHex(createEncoder('big5').encode('十卅').bytes), 'a451a4ca')
  // Shift_JIS: IBM extensions are written in FA-FC, not the NEC-selected ED-EE copies.
  assert.equal(toHex(createEncoder('shift_jis').encode('纊').bytes), 'fa5c')
})

test('writes GB18030 four-byte characters instead of calling them unencodable', () => {
  const out = createEncoder('gb18030').encode('😀¥')
  assert.deepEqual(out.unencodable, [])
  assert.equal(toHex(out.bytes), '9439fc3681308436')
  assert.equal(decodeBytes(out.bytes, 'gb18030'), '😀¥')
})

test('refuses U+FFFD in every encoding, so unreadable bytes are never rewritten silently', () => {
  // UTF-8 61 FF 62 reads as a�b; saving it back would turn FF into EF BF BD.
  const save = encodeForSave('a�b', 'utf-8', new Uint8Array([0x61, 0xff, 0x62]))
  assert.equal(save.ok, false)
  assert.deepEqual(save.unencodable, ['�'])
})
