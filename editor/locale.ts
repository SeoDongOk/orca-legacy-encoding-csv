import type { Encoding } from './decode'

export type UiLabels = {
  language: 'ko' | 'en'
  delimiters: Record<string, string>
  encodings: Record<Encoding, string>
}

const ENGLISH: UiLabels = {
  language: 'en',
  delimiters: { ',': ', (comma)', ';': '; (semicolon)', '\t': 'Tab' },
  encodings: {
    'utf-8': 'UTF-8',
    'euc-kr': 'CP949 / EUC-KR (Korean)',
    shift_jis: 'Shift_JIS / CP932 (Japanese)',
    gb18030: 'GB18030 / GBK (Simplified Chinese)',
    big5: 'Big5 (Traditional Chinese)',
    'windows-1252': 'Windows-1252 (Western)',
    'windows-1251': 'Windows-1251 (Cyrillic)',
    'utf-16le': 'UTF-16 LE',
    'utf-16be': 'UTF-16 BE'
  }
}

const KOREAN: UiLabels = {
  language: 'ko',
  delimiters: { ',': ', (쉼표)', ';': '; (세미콜론)', '\t': '탭' },
  encodings: {
    'utf-8': 'UTF-8',
    'euc-kr': 'CP949 / EUC-KR (한국어)',
    shift_jis: 'Shift_JIS / CP932 (일본어)',
    gb18030: 'GB18030 / GBK (중국어 간체)',
    big5: 'Big5 (중국어 번체)',
    'windows-1252': 'Windows-1252 (서유럽)',
    'windows-1251': 'Windows-1251 (키릴 문자)',
    'utf-16le': 'UTF-16 LE',
    'utf-16be': 'UTF-16 BE'
  }
}

export function uiLabels(locale: string): UiLabels {
  return locale.toLowerCase().startsWith('ko') ? KOREAN : ENGLISH
}
