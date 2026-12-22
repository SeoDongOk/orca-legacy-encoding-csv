// The sidebar panel's open files, kept across Orca rebuilding its frame (closing the sidebar, a trip
// to Settings, a theme change: orca#52649). The frame is its own page, so sessionStorage dies with it;
// localStorage survives, which means the files sit on disk in Orca's profile until they are closed, or
// until the panel next opens after 12 h (nothing runs while it is closed).
import { ENCODINGS } from './decode'
import { hasEdits, newDoc, type Doc } from './doc'
import type { Change } from './undo'

export const SNAPSHOT_KEY = 'legacy-encoding-csv:panel'
// ponytail: a fixed 12 h, so a file never closed does not stay on disk for good; a setting if people ask.
export const MAX_AGE_MS = 12 * 60 * 60 * 1000
// ponytail: about what a browser's localStorage holds (UTF-16, 5–10 MB); larger sets skip straight to
// the edited files instead of building a string that cannot be stored.
const MAX_CHARS = 4_000_000
const DELIMITERS = new Set(['auto', ',', ';', '\t'])

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

// Encoding the bytes is the slow part; they never change for a Doc, so do it once.
const base64 = new WeakMap<Uint8Array, string>()
function toBase64(bytes: Uint8Array): string {
  let out = base64.get(bytes)
  if (out !== undefined) return out
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  out = btoa(binary)
  base64.set(bytes, out)
  return out
}
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

function pack(d: Doc) {
  return {
    bytes: toBase64(d.bytes),
    fileType: d.fileType,
    name: d.name,
    view: d.view,
    encoding: d.encoding,
    delimiter: d.delimiter,
    detected: d.detected, // a language change in Settings must not re-read a file under its edits
    editing: d.editing,
    edits: [...d.edits],
    editedText: d.editedText,
    dirty: d.dirty,
    query: d.query,
    sort: d.sort,
    widths: [...d.widths],
    frozen: d.frozen,
    bannerClosed: d.bannerClosed,
    undo: d.history.undo,
    redo: d.history.redo
  }
}

/** Writes the open files; when they do not fit, keeps only the edited ones. Returns how many files
 *  were left out (all of them when even that fails), so the panel can say they will not come back. */
export function persist(store: Store, docs: Doc[], current: number, now = Date.now()): number {
  if (docs.length === 0) {
    store.removeItem(SNAPSHOT_KEY)
    return 0
  }
  for (const keep of [docs, docs.filter(hasEdits)]) {
    if (keep.length === 0 || keep.reduce((n, d) => n + toBase64(d.bytes).length, 0) > MAX_CHARS) continue
    try {
      const at = Math.max(keep.indexOf(docs[current]), 0)
      store.setItem(SNAPSHOT_KEY, JSON.stringify({ v: 1, savedAt: now, current: at, docs: keep.map(pack) }))
      return docs.length - keep.length
    } catch {
      // over the quota: try again with less
    }
  }
  store.removeItem(SNAPSHOT_KEY)
  return docs.length
}

const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string')
const isChange = (x: any): x is Change =>
  x && Number.isInteger(x.row) && Number.isInteger(x.col) && typeof x.before === 'string' && typeof x.after === 'string'
const changes = (x: unknown): Change[] => (Array.isArray(x) ? x.filter(isChange) : [])

function unpack(x: any): Doc | null {
  if (!x || typeof x.bytes !== 'string' || typeof x.fileType !== 'string') return null
  const d = newDoc(fromBase64(x.bytes), x.fileType, typeof x.name === 'string' ? x.name : undefined)
  if (x.view === 'table' || x.view === 'text') d.view = x.view
  const known = (e: unknown) => (ENCODINGS as readonly unknown[]).includes(e)
  if (x.encoding === 'auto' || known(x.encoding)) d.encoding = x.encoding
  if (known(x.detected)) d.detected = x.detected
  if (DELIMITERS.has(x.delimiter)) d.delimiter = x.delimiter
  d.editing = x.editing === true
  if (Array.isArray(x.edits)) for (const e of x.edits) if (Array.isArray(e) && Number.isInteger(e[0]) && isStrings(e[1])) d.edits.set(e[0], e[1])
  if (typeof x.editedText === 'string') d.editedText = x.editedText
  d.dirty = x.dirty === true
  if (typeof x.query === 'string') d.query = x.query
  if (x.sort && Number.isInteger(x.sort.col) && (x.sort.dir === 'asc' || x.sort.dir === 'desc')) d.sort = { col: x.sort.col, dir: x.sort.dir }
  if (Array.isArray(x.widths)) for (const w of x.widths) if (Array.isArray(w) && Number.isInteger(w[0]) && Number.isFinite(w[1])) d.widths.set(w[0], w[1])
  if (Number.isInteger(x.frozen) && x.frozen >= 0) d.frozen = x.frozen
  d.bannerClosed = x.bannerClosed === true
  d.history = { undo: changes(x.undo), redo: changes(x.redo) }
  return d
}

const unpackOrSkip = (x: unknown) => {
  try {
    return unpack(x)
  } catch {
    return null // one damaged file (bad base64) must not cost the others
  }
}

/** The files the last frame left, or null when there are none, they are stale or unreadable. */
export function restore(store: Store, now = Date.now()): { docs: Doc[]; current: number } | null {
  try {
    const saved = JSON.parse(store.getItem(SNAPSHOT_KEY) ?? 'null')
    if (saved?.v !== 1 || !Array.isArray(saved.docs) || !(now - saved.savedAt < MAX_AGE_MS)) throw new Error('stale')
    const docs = saved.docs.map(unpackOrSkip).filter((d: Doc | null): d is Doc => d !== null)
    if (docs.length === 0) throw new Error('empty')
    return { docs, current: Math.min(Math.max(Number(saved.current) || 0, 0), docs.length - 1) }
  } catch {
    store.removeItem(SNAPSHOT_KEY) // stale, from another version or damaged: never leave it lying on disk
    return null
  }
}
