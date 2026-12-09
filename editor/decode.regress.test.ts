import { assert, test } from 'orca/testing'
import { decodeBytes, detectEncoding, type Encoding } from './decode'

const hex = (h: string) => new Uint8Array(h.match(/../g)!.map((b) => parseInt(b, 16)))
const LOCALES = ['ko', 'ja', 'zh-CN', 'zh-TW', 'ru', 'en']

// Files that broke detection in review (2026-12-09): Western files under CJK locales, a few
// accidental Big5 pairs, all-caps Cyrillic, Korean with symbols, Chinese with full-width punctuation.
const CASES: Record<string, [string, Encoding, string]> = {
  deUmlaut: ['Name,Ort\nMüller,Köln\nSchröder,Düsseldorf\n', 'windows-1252', '4e616d652c4f72740a4dfc6c6c65722c4bf66c6e0a53636872f66465722c44fc7373656c646f72660a'],
  frAccent: ['Nom,Ville\nÉric,Orléans\n', 'windows-1252', '4e6f6d2c56696c6c650ac97269632c4f726ce9616e730a'],
  ptTilde: ['Nome,Cidade\nJoão,Ação\n', 'windows-1252', '4e6f6d652c4369646164650a4a6fe36f2c41e7e36f0a'],
  esAcute: ['Nombre,Ciudad\nÁlvaro,Ávila\nÁngel,Málaga\n', 'windows-1252', '4e6f6d6272652c4369756461640ac16c7661726f2cc176696c610ac16e67656c2c4de16c6167610a'],
  degree: ['Ciudad,Temp\nMadrid,25°C\nSevilla,30°C\n', 'windows-1252', '4369756461642c54656d700a4d61647269642c3235b0430a536576696c6c612c3330b0430a'],
  ruCaps: ['ИМЯ,ОТДЕЛ,СУММА\nИван,Разработка,15000\n', 'windows-1251', 'c8ccdf2cced2c4c5cb2cd1d3ccccc00ac8e2e0ed2cd0e0e7f0e0e1eef2eae02c31353030300a'],
  ruAbbr: ['Компания,Город\nООО Ромашка,Москва\nОАО Заря,Казань\n', 'windows-1251', 'caeeecefe0ede8ff2cc3eef0eee40acecece20d0eeece0f8eae02ccceef1eae2e00acec0ce20c7e0f0ff2ccae0e7e0edfc0a'],
  koSymbols: ['회사,면적,온도,메모\n㈜카카오,84㎡,25℃,가·나 ※확인\n', 'euc-kr', 'c8b8bbe72cb8e9c0fb2cbfc2b5b52cb8deb8f00aa2dfc4abc4abbfc02c3834a7b32c3235a1c92cb0a1a1a4b3aa20a1d8c8aec0ce0a'],
  zhPunct: ['名称，备注。\n张伟，开发部的测试数据。\n', 'gb18030', 'c3fbb3c6a3acb1b8d7a2a1a30ad5c5ceb0a3acbfaab7a2b2bfb5c4b2e2cad4cafdbedda1a30a']
}

test('review regressions decode to their text with their own encoding', () => {
  for (const [text, encoding, bytes] of Object.values(CASES)) {
    assert.equal(decodeBytes(hex(bytes), encoding), text)
  }
})

test('review regressions are detected under every locale', () => {
  for (const [key, [, encoding, bytes]] of Object.entries(CASES)) {
    for (const locale of LOCALES) {
      assert.equal(detectEncoding(hex(bytes), locale), encoding, `${key} @ ${locale}`)
    }
  }
})

test('detects UTF-16 by its BOM', () => {
  const le = new Uint8Array([0xff, 0xfe, 0x5c, 0xd5, 0x00, 0xae]) // "한글" in UTF-16LE
  assert.equal(detectEncoding(le, 'ko'), 'utf-16le')
  assert.equal(decodeBytes(le, 'utf-16le'), '한글')
})

test('detects from a 64 KiB sample even when the cut lands inside a multibyte character', () => {
  const [, , koBytes] = CASES.koSymbols
  const row = hex(koBytes)
  const big = new Uint8Array(row.length * 6000) // ~300 KB of CP949, past the sample size
  for (let i = 0; i < 6000; i++) big.set(row, i * row.length)
  assert.equal(detectEncoding(big, 'en'), 'euc-kr')
})
