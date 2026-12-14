/** Encodings Windows Excel uses for "CSV" by country, plus UTF-8/UTF-16. Names are WHATWG labels:
 *  `euc-kr` is windows-949 (CP949) and `shift_jis` is windows-31j (CP932). */
export const ENCODINGS = [
  'utf-8',
  'euc-kr',
  'shift_jis',
  'gb18030',
  'big5',
  'windows-1252',
  'windows-1251',
  'utf-16le',
  'utf-16be'
] as const
export type Encoding = (typeof ENCODINGS)[number]

const BOM8 = [0xef, 0xbb, 0xbf]
// ponytail: legacy detection reads one 64 KiB window; enough evidence for a CSV, bounded memory.
const SAMPLE_BYTES = 64 * 1024
const UTF8_CHUNK = 1024 * 1024

const HANGUL = /[가-힣]/g
const KANA = /[぀-ヿ]/g
const HAN = /[一-鿿]/g
const CYRILLIC_LETTER = /[Ѐ-ӿ]/g
// Symbols and punctuation every CJK code page carries (㈜ ㎡ ℃ · ※ ， 。); not evidence of a language.
const NOT_LETTER = /[ -㏿＀-￯ -¿×÷]/g

const startsWith = (bytes: Uint8Array, prefix: number[]) => prefix.every((b, i) => bytes[i] === b)
const count = (text: string, re: RegExp) => text.match(re)?.length ?? 0

/** Non-ASCII characters that are letters of some script (symbols and punctuation left out). */
function letters(text: string): number {
  let wide = 0
  for (const ch of text) if (ch.charCodeAt(0) > 0x7f) wide++
  return wide - count(text, NOT_LETTER)
}

/** Strict decode of the whole file in chunks, so a 50 MB file never becomes one throwaway string. */
function isUtf8(bytes: Uint8Array): boolean {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  try {
    for (let i = 0; i < bytes.length; i += UTF8_CHUNK) {
      decoder.decode(bytes.subarray(i, i + UTF8_CHUNK), { stream: true })
    }
    decoder.decode()
    return true
  } catch {
    return false
  }
}

/** A window that holds the file's first non-ASCII bytes, starting at a line break so it never
 *  starts inside a multibyte character. */
function sampleOf(bytes: Uint8Array): Uint8Array {
  let first = bytes.findIndex((b) => b > 0x7f)
  if (first < 0) first = 0
  let start = first
  while (start > 0 && bytes[start - 1] !== 0x0a) start--
  return bytes.subarray(start, start + SAMPLE_BYTES)
}

/** Strict decode of the sample; `stream` keeps a character cut at the window's end from failing. */
function strict(sample: Uint8Array, encoding: Encoding): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(sample, { stream: true })
  } catch {
    return null
  }
}

/** Real Cyrillic: no Latin letters glued to Cyrillic ones, and no capital right after a lowercase
 *  letter. Other code pages read as windows-1251 come out with random case. */
function looksCyrillic(text: string): boolean {
  const cyr = count(text, CYRILLIC_LETTER)
  if (cyr === 0 || cyr / Math.max(letters(text), 1) < 0.9) return false
  if (/[A-Za-z][Ѐ-ӿ]|[Ѐ-ӿ][A-Za-z]/.test(text)) return false
  const words = text.match(/[Ѐ-ӿ]+/g) ?? []
  const oddCase = words.filter((w) => /[а-яё][А-ЯЁ]/.test(w)).length
  return oddCase / words.length < 0.1
}

/** Real Western text: accented letters sit inside ASCII words (Müller, 25°C). CJK bytes read as
 *  windows-1252 come out as runs of accented letters with no ASCII letters around them. */
function looksWestern(text: string): boolean {
  const chars = [...text]
  let wide = 0
  let anchored = 0
  for (let i = 0; i < chars.length; i++) {
    if (chars[i].charCodeAt(0) <= 0x7f) continue
    wide++
    const isAsciiWord = (ch: string | undefined) => ch !== undefined && /[A-Za-z0-9]/.test(ch)
    if (isAsciiWord(chars[i - 1]) || isAsciiWord(chars[i + 1])) anchored++
  }
  return wide > 0 && anchored / wide >= 0.6
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

/** Each CJK standard puts its everyday characters in one block (GB2312 level 1, Big5 常用字,
 *  JIS level 1). Decoding that block with the platform decoder gives the set with no data file. */
function commonHan(encoding: Encoding, leads: number[], trails: number[]): Set<string> {
  const bytes = leads.flatMap((lead) => trails.flatMap((trail) => [lead, trail]))
  return new Set(new TextDecoder(encoding).decode(Uint8Array.from(bytes)).match(HAN) ?? [])
}

let commonSets: [Encoding, Set<string>][] | undefined
function common(): [Encoding, Set<string>][] {
  commonSets ??= [
    ['gb18030', commonHan('gb18030', range(0xb0, 0xd7), range(0xa1, 0xfe))],
    ['big5', commonHan('big5', range(0xa4, 0xc6), [...range(0x40, 0x7e), ...range(0xa1, 0xfe)])],
    ['shift_jis', commonHan('shift_jis', range(0x88, 0x98), [...range(0x40, 0x7e), ...range(0x80, 0xfc)])]
  ]
  return commonSets
}

/** Han text: the right code page decodes to everyday characters, a wrong one to rare ones. Needs
 *  real evidence (4+ Han characters that are 90% of the letters) and a clear winner. */
function pickByCommonHan(sample: Uint8Array): Encoding | null {
  const scores = common()
    .map(([encoding, set]): [Encoding, number] => {
      const text = strict(sample, encoding)
      const han = text?.match(HAN) ?? []
      if (text === null || han.length < 4 || han.length / Math.max(letters(text), 1) < 0.9) {
        return [encoding, -1]
      }
      return [encoding, han.filter((ch) => set.has(ch)).length / han.length]
    })
    .sort((a, b) => b[1] - a[1])
  const [[best, top], [, second]] = scores
  return top >= 0.9 && top - second >= 0.15 ? best : null
}

/** The code page Windows Excel uses for this Orca UI language. */
export function localeEncoding(locale: string): Encoding {
  const tag = locale.toLowerCase()
  if (tag.startsWith('ko')) return 'euc-kr'
  if (tag.startsWith('ja')) return 'shift_jis'
  if (/^zh-(tw|hk|mo|hant)/.test(tag)) return 'big5'
  if (tag.startsWith('zh')) return 'gb18030'
  if (/^(ru|uk|be|bg|sr|mk|kk)/.test(tag)) return 'windows-1251'
  return 'windows-1252'
}

/** Legacy code pages overlap, so a strict decode alone cannot tell them apart. Order: BOMs and
 *  strict UTF-8, then scripts only one code page produces (Hangul, kana, clean Cyrillic), Western
 *  accents inside ASCII words, everyday Han characters, mostly-Hangul text, then the user's locale.
 *  ponytail: rule-based on a 64 KiB window; a frequency detector (chardetng) is the upgrade. */
export function detectEncoding(bytes: Uint8Array, locale: string): Encoding {
  if (startsWith(bytes, BOM8)) return 'utf-8'
  if (startsWith(bytes, [0xff, 0xfe])) return 'utf-16le'
  if (startsWith(bytes, [0xfe, 0xff])) return 'utf-16be'
  if (isUtf8(bytes)) return 'utf-8'

  const sample = sampleOf(bytes)
  const korean = strict(sample, 'euc-kr')
  const hangul = korean === null ? 0 : count(korean, HANGUL)
  const koreanLetters = korean === null ? 0 : Math.max(letters(korean), 1)
  if (korean !== null && hangul / koreanLetters >= 0.9) return 'euc-kr'
  const japanese = strict(sample, 'shift_jis')
  if (japanese !== null && count(japanese, KANA) / Math.max(letters(japanese), 1) >= 0.15) return 'shift_jis'
  const cyrillic = strict(sample, 'windows-1251')
  if (cyrillic !== null && looksCyrillic(cyrillic)) return 'windows-1251'
  const western = strict(sample, 'windows-1252')
  if (western !== null && looksWestern(western)) return 'windows-1252'
  const han = pickByCommonHan(sample)
  if (han !== null) return han
  if (korean !== null && hangul >= 2 && hangul / koreanLetters >= 0.5) return 'euc-kr'

  const preferred = localeEncoding(locale)
  const decoded = preferred === 'windows-1252' ? null : strict(sample, preferred)
  if (decoded !== null && preferred !== 'windows-1251' && /[぀-ヿ一-鿿가-힣]/.test(decoded)) {
    return preferred
  }
  return preferred === 'windows-1251' ? 'windows-1251' : 'windows-1252'
}

export type Candidate = { encoding: Encoding; preview: string }

/** Other encodings that read the file's first non-ASCII window without an unreadable byte, each
 *  with that window's first non-ASCII line so the person can see which one reads right. UTF-16
 *  without a BOM is left out (any even run of bytes decodes), and the single-byte code pages, which
 *  decode anything, only when their text looks like their script. */
export function readableEncodings(bytes: Uint8Array): Candidate[] {
  const sample = sampleOf(bytes)
  const out: Candidate[] = []
  for (const encoding of ENCODINGS) {
    if (encoding === 'utf-16le' || encoding === 'utf-16be') continue
    const text = strict(sample, encoding)
    if (text === null) continue
    if (encoding === 'windows-1251' && !looksCyrillic(text)) continue
    if (encoding === 'windows-1252' && !looksWestern(text)) continue
    const line = text.split(/\r\n|\n|\r/).find((l) => /[^\x00-\x7f]/.test(l)) ?? ''
    out.push({ encoding, preview: [...line.trim()].slice(0, 40).join('') })
  }
  return out
}

/** Decodes without failing; a wrong pick shows U+FFFD the user can switch away from. The platform
 *  decoder drops a leading UTF-8 or UTF-16 BOM by itself. */
export function decodeBytes(bytes: Uint8Array, encoding: Encoding): string {
  return new TextDecoder(encoding).decode(bytes)
}

/** UTF-8 with a BOM: Excel reads that as UTF-8 instead of the system code page. */
export function encodeUtf8WithBom(text: string): Uint8Array {
  const body = new TextEncoder().encode(text)
  const out = new Uint8Array(body.length + 3)
  out.set(BOM8, 0)
  out.set(body, 3)
  return out
}
