import { assert, test } from 'orca/testing'
import { decodeBytes, detectEncoding, encodeUtf8WithBom, readableEncodings, type Encoding } from './decode'

const hex = (h: string) => new Uint8Array(h.match(/../g)!.map((b) => parseInt(b, 16)))
const utf8 = (s: string) => new TextEncoder().encode(s)

// Bytes as each country's Windows Excel saves a CSV (Python codecs cp949, shift_jis, gb18030, big5, cp1252, cp1251).
const FIXTURES: Record<string, [string, Encoding, string]> = {
  ko: ['이름,부서,금액\n김개발,개발팀,15000\n박규칙,운영팀,8000\n', 'euc-kr', 'c0ccb8a72cbacebcad2cb1ddbed70ab1e8b0b3b9df2cb0b3b9dfc6c02c31353030300ab9dab1d4c4a22cbfeebfb5c6c02c383030300a'],
  jaKana: ['名前,部署,メモ\n山田太郎,開発部,テスト用のデータです\n', 'shift_jis', '96bc914f2c95948f902c838183820a8e52936391be98592c8a4a94ad95942c836583588367977082cc8366815b835e82c582b70a'],
  jaKanji: ['名前,部署,金額\n山田太郎,開発部,15000\n', 'shift_jis', '96bc914f2c95948f902c8be08a7a0a8e52936391be98592c8a4a94ad95942c31353030300a'],
  zhCN: ['名称,部门,备注\n张伟,开发部,测试数据\n', 'gb18030', 'c3fbb3c62cb2bfc3c52cb1b8d7a20ad5c5ceb02cbfaab7a2b2bf2cb2e2cad4cafdbedd0a'],
  zhTW: ['名稱,部門,備註\n張偉,開發部,測試資料\n', 'big5', 'a657bad92cb3a1aaf92cb3c6b5f90ab169b0b62cb67db56fb3a12cb4fab8d5b8eaaec60a'],
  fr: ['Prénom,Société\nÉlodie,Crème brûlée SA\n', 'windows-1252', '5072e96e6f6d2c536f6369e974e90ac96c6f6469652c4372e86d65206272fb6ce9652053410a'],
  ru: ['Имя,Отдел\nИван,Разработка\nМария,Продажи\n', 'windows-1251', 'c8ecff2ccef2e4e5eb0ac8e2e0ed2cd0e0e7f0e0e1eef2eae00acce0f0e8ff2ccff0eee4e0e6e80a']
}
const OWN_LOCALE: Record<string, string> = { ko: 'ko', jaKana: 'ja', jaKanji: 'ja', zhCN: 'zh-CN', zhTW: 'zh-TW', fr: 'fr', ru: 'ru' }
const LOCALES = ['ko', 'ja', 'zh-CN', 'zh-TW', 'ru', 'en']

test('each fixture decodes back to its text with its own encoding', () => {
  for (const [text, encoding, bytes] of Object.values(FIXTURES)) {
    assert.equal(decodeBytes(hex(bytes), encoding), text)
  }
})

test("detects a file from the user's own country under their Orca locale", () => {
  for (const [key, [, encoding, bytes]] of Object.entries(FIXTURES)) {
    assert.equal(detectEncoding(hex(bytes), OWN_LOCALE[key]), encoding, key)
  }
})

test("detects every fixture under every locale, including kanji-only Japanese and Chinese", () => {
  for (const key of Object.keys(FIXTURES)) {
    const [, encoding, bytes] = FIXTURES[key]
    for (const locale of LOCALES) {
      assert.equal(detectEncoding(hex(bytes), locale), encoding, `${key} @ ${locale}`)
    }
  }
})

test('keeps valid UTF-8 under every locale, including Hangul whose UTF-8 bytes contain 0x9C', () => {
  for (const locale of LOCALES) {
    assert.equal(detectEncoding(utf8('개발,규칙\n名前\n'), locale), 'utf-8')
  }
  assert.equal(decodeBytes(utf8('개발,규칙\n'), 'utf-8'), '개발,규칙\n')
})

test('strips a UTF-8 BOM and treats plain ASCII as UTF-8', () => {
  const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8('a,b\n')])
  assert.equal(detectEncoding(bom, 'ko'), 'utf-8')
  assert.equal(decodeBytes(bom, 'utf-8'), 'a,b\n')
  assert.equal(detectEncoding(utf8('id,count\n1,2\n'), 'ko'), 'utf-8')
})

test('saves as UTF-8 with a BOM so Excel opens the text correctly', () => {
  const [text] = FIXTURES.ko
  const out = encodeUtf8WithBom(text)
  assert.deepEqual([...out.slice(0, 3)], [0xef, 0xbb, 0xbf])
  assert.equal(decodeBytes(out, 'utf-8'), text)
})

test('offers the encodings that read a garbled file, with a preview line, and not UTF-16 or garbage 1252', () => {
  const [, , ko] = FIXTURES.ko
  const offered = readableEncodings(hex(ko))
  const korean = offered.find((c) => c.encoding === 'euc-kr')
  assert.equal(korean?.preview, '이름,부서,금액')
  assert.ok(!offered.some((c) => c.encoding === 'utf-8' || c.encoding.startsWith('utf-16') || c.encoding === 'windows-1252'))
  const [, , ru] = FIXTURES.ru
  assert.ok(readableEncodings(hex(ru)).some((c) => c.encoding === 'windows-1251' && c.preview === 'Имя,Отдел'))
})
