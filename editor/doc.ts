import type { Candidate, Encoding } from './decode'
import type { Sort } from './table'
import type { History } from './undo'

const TABLE_TYPES = new Set(['csv', 'tsv'])

/** One opened file, its view, the person's picks and their edits, kept while they switch files. */
export type Doc = {
  bytes: Uint8Array
  fileType: string
  name?: string
  view: 'table' | 'text'
  encoding: string // 'auto' or an Encoding
  delimiter: string // 'auto' or a delimiter
  detected: Encoding | null
  editing: boolean
  edits: Map<number, string[]> // table: edited rows by index, header included
  editedText: string | null // text view: the edited text
  dirty: boolean // edited since the last save
  version: number // bumped on every edit, so a save only clears `dirty` for what it wrote
  closeArmed: boolean
  // table view only: what is shown, never what is saved
  query: string
  sort: Sort
  widths: Map<number, number>
  frozen: number // leading columns kept in view when scrolling sideways, as Excel's freeze panes
  candidates: Candidate[] | null // other encodings that read the file, worked out once when it looks garbled
  bannerClosed: boolean
  history: History // cell edits to undo and redo (table view)
}

/** Edits stay with a file after it is saved (the save writes a copy), so they, not `dirty`, lock its reading. */
export const hasEdits = (d: { edits: Map<number, string[]>; editedText: string | null }) => d.edits.size > 0 || d.editedText !== null

export function newDoc(bytes: Uint8Array, fileType: string, fileName?: string): Doc {
  const type = fileType.toLowerCase()
  return {
    bytes,
    fileType: type,
    name: fileName,
    view: TABLE_TYPES.has(type) ? 'table' : 'text',
    encoding: 'auto',
    delimiter: 'auto',
    detected: null,
    editing: false,
    edits: new Map(),
    editedText: null,
    dirty: false,
    version: 0,
    closeArmed: false,
    query: '',
    sort: null,
    widths: new Map(),
    frozen: 0,
    candidates: null,
    bannerClosed: false,
    history: { undo: [], redo: [] }
  }
}
