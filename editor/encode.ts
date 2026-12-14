import { decodeBytes, type Encoding } from './decode'

export type Encoded = { bytes: Uint8Array; unencodable: string[] }
export type Encoder = { encode(text: string): Encoded }

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

/** Byte layout of each legacy code page: lead and trail bytes of its double-byte characters, plus
 *  single high bytes (Shift_JIS half-width katakana, the whole upper half of 1251/1252). Leads the
 *  WHATWG encoders never write are left out: Big5 below A1 (HKSCS) and Shift_JIS ED-EF (NEC-selected
 *  copies of the IBM extensions, which are written in FA-FC). */
const LAYOUT: Partial<Record<Encoding, { leads: number[]; trails: number[]; singles: number[] }>> = {
  'euc-kr': { leads: range(0x81, 0xfe), trails: range(0x41, 0xfe), singles: [] },
  shift_jis: { leads: [...range(0x81, 0x9f), ...range(0xe0, 0xec), ...range(0xf0, 0xfc)], trails: range(0x40, 0xfc), singles: range(0xa1, 0xdf) },
  gb18030: { leads: range(0x81, 0xfe), trails: [...range(0x40, 0x7e), ...range(0x80, 0xfe)], singles: [] },
  big5: { leads: range(0xa1, 0xfe), trails: [...range(0x40, 0x7e), ...range(0xa1, 0xfe)], singles: [] },
  'windows-1252': { leads: [], trails: [], singles: range(0x80, 0xff) },
  'windows-1251': { leads: [], trails: [], singles: range(0x80, 0xff) }
}

/** Big5 characters whose standard code is the last of their duplicates (WHATWG "index Big5 pointer"). */
const BIG5_LAST = new Set(['═', '╞', '╪', '╡', '十', '卅'])

const tables = new Map<Encoding, Map<string, number[]>>()

/** The platform has decoders but no legacy encoders, so build the reverse table by decoding every
 *  byte sequence the code page defines, once, with no data file. The first sequence wins where a
 *  character has two, as in the WHATWG encoders. GB18030's four-byte BMP area is decoded too; its
 *  supplementary planes are computed (see `gb18030Supplementary`). Node's euc-kr lacks CP949's
 *  extension Hangul; Chromium has it. */
function table(encoding: Encoding): Map<string, number[]> {
  const cached = tables.get(encoding)
  if (cached) return cached
  const layout = LAYOUT[encoding]!
  const map = new Map<string, number[]>()
  const decoder = new TextDecoder(encoding, { fatal: true })
  const put = (bytes: number[]) => {
    let ch: string
    try {
      ch = decoder.decode(Uint8Array.from(bytes))
    } catch {
      return
    }
    if ([...ch].length !== 1 || ch === '�') return
    if (!map.has(ch) || (encoding === 'big5' && BIG5_LAST.has(ch))) map.set(ch, bytes)
  }
  for (const single of layout.singles) put([single])
  for (const lead of layout.leads) for (const trail of layout.trails) put([lead, trail])
  if (encoding === 'gb18030') {
    // ponytail: ~50k decodes once per session (tens of ms); a shipped range table if that ever shows.
    for (let b1 = 0x81; b1 <= 0x84; b1++)
      for (let b2 = 0x30; b2 <= 0x39; b2++)
        for (let b3 = 0x81; b3 <= 0xfe; b3++) for (let b4 = 0x30; b4 <= 0x39; b4++) put([b1, b2, b3, b4])
  }
  tables.set(encoding, map)
  return map
}

/** GB18030 maps U+10000..U+10FFFF linearly onto four-byte codes from 90 30 81 30. */
function gb18030Supplementary(codePoint: number): number[] {
  let pointer = codePoint - 0x10000 + 189000
  const b1 = Math.floor(pointer / 12600)
  pointer %= 12600
  const b2 = Math.floor(pointer / 1260)
  pointer %= 1260
  return [b1 + 0x81, b2 + 0x30, Math.floor(pointer / 10) + 0x81, (pointer % 10) + 0x30]
}

/** A byte buffer that grows by doubling, so encoding a large file never builds a JS number array. */
function byteSink(size: number) {
  let buf = new Uint8Array(Math.max(16, size))
  let length = 0
  return {
    push(bytes: number[]) {
      if (length + bytes.length > buf.length) {
        const next = new Uint8Array(buf.length * 2)
        next.set(buf)
        buf = next
      }
      for (const b of bytes) buf[length++] = b
    },
    pushByte(b: number) {
      if (length === buf.length) {
        const next = new Uint8Array(buf.length * 2)
        next.set(buf)
        buf = next
      }
      buf[length++] = b
    },
    done: () => buf.slice(0, length)
  }
}

function utf16(text: string, littleEndian: boolean): Uint8Array {
  const out = new Uint8Array(text.length * 2)
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i)
    out[i * 2] = littleEndian ? unit & 0xff : unit >> 8
    out[i * 2 + 1] = littleEndian ? unit >> 8 : unit & 0xff
  }
  return out
}

export function createEncoder(encoding: Encoding): Encoder {
  if (encoding === 'utf-8') return { encode: (text) => ({ bytes: new TextEncoder().encode(text), unencodable: [] }) }
  if (encoding === 'utf-16le' || encoding === 'utf-16be') {
    return { encode: (text) => ({ bytes: utf16(text, encoding === 'utf-16le'), unencodable: [] }) }
  }
  const map = table(encoding)
  return {
    encode(text) {
      const out = byteSink(text.length * 2)
      const missing = new Set<string>()
      for (const ch of text) {
        const code = ch.codePointAt(0)!
        if (code < 0x80) out.pushByte(code)
        else if (encoding === 'gb18030' && code >= 0x10000) out.push(gb18030Supplementary(code))
        else {
          const bytes = map.get(ch)
          if (bytes) out.push(bytes)
          else missing.add(ch)
        }
      }
      return { bytes: out.done(), unencodable: [...missing] }
    }
  }
}

const BOMS: Partial<Record<Encoding, number[]>> = {
  'utf-8': [0xef, 0xbb, 0xbf],
  'utf-16le': [0xff, 0xfe],
  'utf-16be': [0xfe, 0xff]
}

export type SaveResult = { ok: boolean; bytes?: Uint8Array; unencodable: string[] }

/** Bytes for "save in the original encoding": keeps the original's BOM, refuses characters the
 *  code page cannot hold and U+FFFD (bytes the original could not be read with; writing it back
 *  would replace them for good), and only succeeds when the bytes decode back to exactly `text`. */
export function encodeForSave(text: string, encoding: Encoding, original: Uint8Array): SaveResult {
  if (text.includes('�')) return { ok: false, unencodable: ['�'] }
  const { bytes, unencodable } = createEncoder(encoding).encode(text)
  if (unencodable.length > 0) return { ok: false, unencodable }
  const bom = BOMS[encoding] ?? []
  const keepBom = bom.length > 0 && bom.every((b, i) => original[i] === b)
  const out = keepBom ? Uint8Array.from([...bom, ...bytes]) : bytes
  // Never hand over bytes that would read back as anything but what the person sees.
  if (decodeBytes(out, encoding) !== text) return { ok: false, unencodable: [] }
  return { ok: true, bytes: out, unencodable: [] }
}
