import { applyRowEdits, detectDelimiter, lineEnding, parseDelimited, withLineEnding } from './csv'
import { decodeBytes, detectEncoding, ENCODINGS, encodeUtf8WithBom, readableEncodings, type Encoding } from './decode'
import { createEncoder, encodeForSave } from './encode'
import { setDisclosure } from './control-ui'
import { el, isOff, setOff, withTooltip, writeClipboard } from './dom'
import { garbledBanner } from './banner'
import { cellWith, changedCells, lineOf, numericColumns, toCsv, toMarkdown, toTsv, viewOrder, type Sort } from './table'
import { localized, t } from './strings'
import { STYLE } from './style'
import { hasEdits, newDoc, type Doc } from './doc'
import { CELL_MIX, PALETTE } from './palette'
import { moveFrom, type Move } from './nav'
import { record, setCell, step } from './undo'
import { matchesIn } from './highlight'
import { persist, restore } from './snapshot'

const SHORT: Record<Encoding, string> = {
  'utf-8': 'UTF-8',
  'euc-kr': 'CP949',
  shift_jis: 'Shift_JIS',
  gb18030: 'GB18030',
  big5: 'Big5',
  'windows-1252': 'Windows-1252',
  'windows-1251': 'Windows-1251',
  'utf-16le': 'UTF-16 LE',
  'utf-16be': 'UTF-16 BE'
}

// ponytail: draws at most this many rows and cells; virtual scrolling if people open bigger files here.
const MAX_ROWS = 5000
const MAX_CELLS = 200_000
const MAX_CELL_CHARS = 2000
// ponytail: a plain textarea edits text files up to this size; a real code editor if people need more.
const MAX_TEXT_EDIT_BYTES = 5 * 1024 * 1024
// ponytail: every opened file stays in memory until closed; cap it so a mass drop cannot exhaust the frame.
const MAX_FILES = 20
// ponytail: marks the first this many search matches; past that the filter alone shows them.
const MAX_HIGHLIGHTS = 2000
const SAVE_STATE_MS = 300

const LABELS = localized.encodings
const DELIMITERS = localized.delimiters

/** Invisible or direction-changing characters would show as nothing in a tooltip; name them instead. */
const visible = (ch: string) =>
  /[\p{C}\p{Z}]/u.test(ch) && ch !== ' ' ? `U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}` : ch

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i])

export type Viewer = {
  /** Shows a file's raw bytes. `name` (when known) names the saved copies. */
  show(bytes: Uint8Array, fileType: string, name?: string): void
}

/** What `render` worked out for the shown file; the save buttons and edits use it. */
type Shown = {
  encoding: Encoding
  decoded: string
  // table only
  rows: string[][]
  spans: [number, number][]
  skip: number
  delimiter: string
  cut: boolean
  // text only: the file's line ending, null when it mixes them
  eol: string | null
}

/** The toolbar and the table or text view both the tab editor and the sidebar panel use. `picker`
 *  adds an Open button and drag-and-drop for one or more files: a file the person picks reaches
 *  the frame as raw bytes, which Orca's own text read (UTF-8 only) does not give a custom editor. */
export function createViewer({ picker = false }: { picker?: boolean } = {}): Viewer {
  document.documentElement.lang = localized.language
  const style = el('style')
  style.textContent = STYLE
  document.head.append(style)

  const bar = el('div', 'bar')
  const name = el('span', 'name')
  const fileSelect = el('select')
  fileSelect.hidden = true
  const close = el('button')
  close.textContent = t.close
  close.hidden = true
  const badge = el('button', 'badge')
  badge.hidden = true
  badge.setAttribute('aria-haspopup', 'dialog')
  const encodingSelect = el('select')
  encodingSelect.append(...ENCODINGS.map((e) => new Option(LABELS[e], e)))
  const delimiterSelect = el('select')
  delimiterSelect.append(...Object.entries(DELIMITERS).map(([v, l]) => new Option(l, v)))
  const encodingField = el('label', 'field')
  encodingField.append(t.encoding, encodingSelect)
  const delimiterField = el('label', 'field')
  delimiterField.append(t.delimiter, delimiterSelect)
  const detectAgain = el('button')
  detectAgain.textContent = t.detectAgain
  const settingsMenu = el('div', 'menu settings-menu')
  settingsMenu.setAttribute('role', 'dialog')
  const menuNote = el('div', 'menu-note')
  menuNote.textContent = t.lockNotice
  menuNote.hidden = true
  const colors = el('input')
  colors.type = 'checkbox'
  colors.checked = true
  const colorsField = el('label', 'check')
  colorsField.append(colors, t.colors)
  settingsMenu.append(menuNote, encodingField, delimiterField, detectAgain, colorsField)
  const settingsWrap = el('span', 'disclosure')
  settingsWrap.append(badge, settingsMenu)
  setDisclosure(badge, settingsMenu, false)
  const edit = el('button')
  edit.hidden = true
  const editWrap = withTooltip(edit)
  const modified = el('span', 'modified')
  const saveOriginal = el('button')
  saveOriginal.hidden = true
  saveOriginal.setAttribute('role', 'menuitem')
  const saveOriginalWrap = withTooltip(saveOriginal)
  const saveUtf8 = el('button')
  saveUtf8.textContent = t.saveUtf8
  saveUtf8.hidden = true
  saveUtf8.setAttribute('role', 'menuitem')
  const saveUtf8Wrap = withTooltip(saveUtf8)
  const save = el('button')
  save.textContent = t.save
  save.hidden = true
  save.setAttribute('aria-haspopup', 'menu')
  save.setAttribute('aria-keyshortcuts', 'Meta+S Control+S')
  save.title = t.saveShortcut
  const saveMenu = el('div', 'menu save-menu')
  saveMenu.setAttribute('role', 'menu')
  saveMenu.append(saveOriginalWrap, saveUtf8Wrap)
  const saveWrap = el('span', 'disclosure')
  saveWrap.append(save, saveMenu)
  setDisclosure(save, saveMenu, false)
  const search = el('input', 'search')
  search.type = 'search'
  search.placeholder = t.search
  search.setAttribute('aria-label', t.search)
  search.hidden = true
  const copy = el('button')
  copy.textContent = t.copy
  copy.hidden = true
  copy.setAttribute('aria-haspopup', 'menu')
  const copyMenu = el('div', 'menu save-menu')
  copyMenu.setAttribute('role', 'menu')
  const copyAs = (label: string, format: (rows: string[][]) => string) => {
    const item = el('button')
    item.textContent = label
    item.setAttribute('role', 'menuitem')
    item.addEventListener('click', () => {
      setDisclosure(copy, copyMenu, false)
      copyShown(format)
    })
    return item
  }
  copyMenu.append(copyAs(t.copyTsv, toTsv), copyAs(t.copyMarkdown, toMarkdown), copyAs(t.copyCsv, toCsv))
  const copyWrap = el('span', 'disclosure')
  copyWrap.append(copy, copyMenu)
  setDisclosure(copy, copyMenu, false)
  const columnStyle = el('style') // widths the person dragged
  const layoutStyle = el('style') // numeric alignment and column colors
  const freezeStyle = el('style') // frozen columns
  const detail = el('div', 'detail')
  detail.setAttribute('role', 'dialog')
  detail.hidden = true
  const detailText = el('pre')
  const detailCopy = el('button')
  detailCopy.textContent = t.detailCopy
  const detailClose = el('button')
  detailClose.textContent = t.detailClose
  const detailActions = el('div', 'actions')
  detailActions.append(detailCopy, detailClose)
  detail.append(detailText, detailActions)
  const note = el('span', 'note')
  note.setAttribute('role', 'status')
  const jump = el('button', 'jump')
  jump.textContent = t.jump
  jump.hidden = true
  const status = el('div', 'status')
  status.append(note, jump)
  const banner = el('div', 'banner')
  banner.setAttribute('role', 'status')
  banner.hidden = true
  const scroll = el('div', 'scroll')
  const hint = el('div', 'hint')
  hint.textContent = t.drop

  const docs: Doc[] = []
  let current = -1
  let shown: Shown | null = null
  // What render() said about the file (row count, cut, unreadable); search results show on top of it.
  let baseNote = { text: '', warn: false }
  let searchTimer: ReturnType<typeof setTimeout> | undefined
  // Rows of the drawn table in display order, header (0) first: keys move through what is on screen.
  let displayRows: number[] = []
  // The table cell being typed in and its value when focus arrived, for Esc and for undo.
  let typing: { doc: Doc; node: HTMLElement; start: string } | null = null
  // Where the first character the original encoding cannot hold sits, for the "go to it" button.
  let problem: { row: number; col: number } | { text: string } | null = null

  const doc = () => docs[current]

  /** The text "save" writes: the decoded file with this file's edits applied. */
  function currentText(): string {
    const d = doc()
    if (!d || !shown) return ''
    if (d.view === 'text') return d.editedText === null ? shown.decoded : withLineEnding(d.editedText, shown.eol ?? '\n')
    return d.edits.size === 0 ? shown.decoded : applyRowEdits(shown.decoded, shown.skip, shown.spans, d.edits, shown.delimiter)
  }

  function say(message: string, warn = false): void {
    note.className = warn ? 'note warn' : 'note'
    note.textContent = message
  }

  /** Edit button, modified mark, and whether "save in the original encoding" can run, with why not. */
  function refreshControls(): void {
    const d = doc()
    if (!d || !shown) return
    const why =
      d.view === 'table'
        ? shown.cut ? t.noEditCut : ''
        : d.bytes.length > MAX_TEXT_EDIT_BYTES ? t.noEditBig : shown.eol === null ? t.noEditMixed : ''
    edit.hidden = false
    edit.textContent = d.editing ? t.editOn : t.editOff
    edit.className = d.editing ? 'on' : ''
    edit.setAttribute('aria-pressed', String(d.editing))
    setOff(edit, why !== '', why)
    refreshModified(d)
    const locked = hasEdits(d)
    menuNote.hidden = !locked
    badge.textContent = `${locked ? '🔒 ' : ''}${SHORT[shown.encoding]}${d.encoding === 'auto' ? ` · ${t.detected}` : ''}`
    encodingSelect.disabled = locked
    // A `sep=` line names the separator; editing with another one would contradict it.
    delimiterSelect.disabled = locked || shown.skip > 0
    detectAgain.disabled = locked

    const short = SHORT[shown.encoding]
    saveOriginal.hidden = false
    saveOriginal.textContent = t.saveOriginal(short)
    // Without edits the save is a byte copy of the original, so there is nothing to check (or to encode).
    const text = hasEdits(d) ? currentText() : ''
    const unencodable = text ? createEncoder(shown.encoding).encode(text).unencodable : []
    problem = unencodable.length === 0 || text.includes('�') ? null : d.view === 'table' ? cellWith(d.edits, unencodable[0]) : { text: unencodable[0] }
    jump.hidden = problem === null
    if (text.includes('�')) setOff(saveOriginal, true, t.unreadable)
    else if (unencodable.length > 0) setOff(saveOriginal, true, t.cannotEncode(short, unencodable.map(visible), whereIs(text, unencodable[0])))
    else setOff(saveOriginal, false, '')
    saveUtf8.hidden = false
    save.hidden = false
    search.hidden = d.view !== 'table'
    copy.hidden = d.view !== 'table'
    setOff(saveUtf8, !orca.files, '')
    if (!orca.files) setOff(saveOriginal, true, '')
  }

  let refreshTimer: ReturnType<typeof setTimeout> | undefined
  let keepTimer: ReturnType<typeof setTimeout> | undefined
  let leftOut = 0
  /** Encoding the whole text on every key press is wasteful; check once typing pauses. */
  function refreshSoon(): void {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(refreshControls, 200)
  }

  function markEdited(): void {
    const d = doc()
    if (!d) return
    d.dirty = hasEdits(d) // an edit undone or typed back to the file leaves nothing to lose
    d.version += 1
    d.closeArmed = false
    banner.hidden = true // edits lock the encoding: its choices would only be refused
    refreshModified(d)
    refreshSoon()
    keepSoon()
  }

  /** "● Modified · N cells" and a primary save button while there is something unsaved. */
  function refreshModified(d: Doc): void {
    const n = d.view === 'table' && shown ? changedCells(d.edits, shown.rows) : 0
    modified.textContent = d.dirty ? t.modified(n) : ''
    save.className = d.dirty ? 'primary' : ''
  }

  /** Where a character first shows up: the row (as the `#` column numbers it) and column in a table,
   *  the line in text. */
  function whereIs(text: string, ch: string): string {
    const d = doc()
    if (d?.view !== 'table' || !shown) return t.atLine(lineOf(text, ch))
    const at = cellWith(d.edits, ch)
    if (!at) return ''
    const header = (d.edits.get(0) ?? shown.rows[0] ?? [])[at.col]
    const column = header || String(at.col + 1)
    return at.row === 0 ? t.atHeader(column) : t.atCell(at.row, column)
  }

  function cell(tag: 'span' | 'td', value: string, row: number, col: number, editable: boolean): HTMLElement {
    const node: HTMLElement = el(tag)
    const original = () => shown?.rows[row]?.[col] ?? ''
    if (value !== original()) node.classList.add('changed')
    const cutCell = value.length > MAX_CELL_CHARS
    // never innerHTML: cells are untrusted file data
    node.textContent = cutCell ? `${value.slice(0, MAX_CELL_CHARS)}…` : value
    if (editable && cutCell) node.title = t.cellCut
    if (!editable) node.addEventListener('dblclick', () => openDetail(value))
    if (editable && !cutCell) {
      node.contentEditable = 'plaintext-only'
      const put = (text: string) => {
        const d = doc()
        if (!d || !shown) return
        setCell(d.edits, shown.rows, row, col, text)
        node.classList.toggle('changed', text !== original())
        markEdited()
      }
      // As in a spreadsheet: Enter goes down, Tab right (Shift+Tab left), Esc drops what was typed in
      // the cell; Shift+Enter adds a line break. Not while an IME composes.
      node.addEventListener('keydown', (event) => {
        if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
        const move: Move | null =
          event.key === 'Enter' && !event.shiftKey ? 'down' : event.key === 'Tab' ? (event.shiftKey ? 'previous' : 'next') : null
        if (move) {
          event.preventDefault()
          moveTo(row, col, move, node)
        } else if (event.key === 'Escape' && typing?.node === node) {
          if (node.textContent !== typing.start) {
            node.textContent = typing.start
            put(typing.start)
          }
          node.blur()
        }
      })
      node.addEventListener('input', () => put(node.textContent ?? ''))
      node.addEventListener('focus', () => {
        const d = doc()
        if (d) typing = { doc: d, node, start: node.textContent ?? '' }
      })
      node.addEventListener('blur', () => {
        const after = node.textContent ?? ''
        // The file the cell belongs to, not the one shown now: a drop can switch files mid-edit.
        if (typing?.node === node && after !== typing.start) {
          record(typing.doc.history, { row, col, before: typing.start, after })
          keepSoon()
        }
        if (typing?.node === node) typing = null
      })
    }
    return node
  }

  /** The drawn cell for a file row and column, or null when the table does not show it. */
  function cellAt(row: number, col: number): HTMLElement | null {
    const table = scroll.querySelector('table')
    if (!table) return null
    if (row === 0) return (table.tHead?.rows[0]?.cells[col + 1]?.firstElementChild as HTMLElement | null) ?? null
    const i = displayRows.indexOf(row)
    return i > 0 ? (table.tBodies[0]?.rows[i - 1]?.cells[col + 1] ?? null) : null
  }

  /** Moves the cursor to the next cell (in display order) and selects its text, so typing replaces it. */
  function moveTo(row: number, col: number, move: Move, from: HTMLElement): void {
    const at = moveFrom({ row: displayRows.indexOf(row), col }, move, displayRows.length, (i) => shown?.rows[displayRows[i]]?.length ?? 0)
    const next = at && cellAt(displayRows[at.row], at.col)
    if (!next?.isContentEditable) return from.blur()
    next.focus()
    const range = document.createRange()
    range.selectNodeContents(next)
    getSelection()?.removeAllRanges()
    getSelection()?.addRange(range)
  }

  /** Scrolls to a cell and marks it; a search that hides it is cleared first. */
  function reveal(row: number, col: number): void {
    const d = doc()
    if (!d || !shown) return
    let node = cellAt(row, col)
    if (!node && d.query) {
      d.query = ''
      search.value = ''
      renderTable(d, shown)
      node = cellAt(row, col)
    }
    if (!node) return
    node.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (node.isContentEditable) node.focus()
    node.classList.add('flash')
    setTimeout(() => node.classList.remove('flash'), 1500)
  }

  /** Marks where the search matches inside the shown cells, without touching the cells (they may be
   *  being edited, and their text is file data that must stay text). */
  function highlightMatches(table: HTMLTableElement, query: string): void {
    if (typeof Highlight === 'undefined' || !CSS.highlights) return
    CSS.highlights.delete('search')
    const length = query.trim().toLocaleLowerCase().length
    if (!length) return
    const ranges: Range[] = []
    for (const td of table.tBodies[0]?.querySelectorAll('td:not(.n)') ?? []) {
      const text = td.firstChild
      if (!(text instanceof Text)) continue
      for (const at of matchesIn(text.data, query, MAX_HIGHLIGHTS - ranges.length)) {
        const range = document.createRange()
        range.setStart(text, at)
        range.setEnd(text, at + length)
        ranges.push(range)
      }
      if (ranges.length >= MAX_HIGHLIGHTS) break
    }
    CSS.highlights.set('search', new Highlight(...ranges))
  }

  /** Per-column widths the person dragged, as rules on the whole column (`#` is column 1). */
  function applyWidths(d: Doc): void {
    columnStyle.textContent = [...d.widths]
      .map(([c, w]) => `tr > :nth-child(${c + 2}) { width: ${w}px; min-width: ${w}px; max-width: ${w}px; overflow: hidden; text-overflow: ellipsis; }`)
      .join('\n')
    applyFreeze(d)
    keepSoon()
  }

  /** Frozen columns stick where they sit in the unfrozen layout (measured with the rules off), on
   *  their row's opaque color, with a line after the last one. Re-measured whenever widths change. */
  function applyFreeze(d: Doc): void {
    freezeStyle.textContent = ''
    if (d.frozen === 0) return
    const heads = Array.from(scroll.querySelectorAll<HTMLElement>('thead th')).slice(1, d.frozen + 1)
    freezeStyle.textContent = [
      ...heads.map(
        (th, c) => `tr > :nth-child(${c + 2}) { position: sticky; left: ${th.offsetLeft}px; z-index: 1; background-color: inherit; }
thead tr > :nth-child(${c + 2}) { z-index: 3; background-color: var(--orca-muted); }`
      ),
      `tr > :nth-child(${heads.length + 1}) { border-right: 2px solid var(--orca-ring); }`
    ].join('\n')
  }

  function headerCell(d: Doc, s: Shown, label: HTMLElement, col: number): HTMLElement {
    const th = el('th')
    const sort = el('button', d.sort?.col === col ? 'sort on' : 'sort')
    sort.textContent = d.sort?.col === col ? (d.sort.dir === 'asc' ? '↑' : '↓') : '↕'
    sort.title = t.sort
    sort.setAttribute('aria-label', t.sort)
    sort.addEventListener('click', () => {
      d.sort = d.sort?.col !== col ? { col, dir: 'asc' } : d.sort.dir === 'asc' ? { col, dir: 'desc' } : null
      renderTable(d, s)
    })
    const grip = el('span', 'grip')
    grip.title = t.resize
    grip.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return
      event.preventDefault()
      grip.setPointerCapture(event.pointerId)
      const startX = event.clientX
      const startWidth = th.getBoundingClientRect().width
      const move = (e: PointerEvent) => {
        d.widths.set(col, Math.max(40, Math.round(startWidth + e.clientX - startX)))
        applyWidths(d)
      }
      grip.addEventListener('pointermove', move)
      const stop = () => {
        grip.removeEventListener('pointermove', move)
        grip.removeEventListener('pointerup', stop)
        grip.removeEventListener('pointercancel', stop)
        grip.removeEventListener('lostpointercapture', stop)
      }
      grip.addEventListener('pointerup', stop)
      grip.addEventListener('pointercancel', stop)
      grip.addEventListener('lostpointercapture', stop)
    })
    grip.addEventListener('dblclick', () => {
      d.widths.delete(col)
      applyWidths(d)
    })
    const pin = el('button', d.frozen === col + 1 ? 'pin on' : 'pin')
    pin.textContent = '📌'
    pin.title = t.freeze
    pin.setAttribute('aria-label', t.freeze)
    pin.setAttribute('aria-pressed', String(d.frozen === col + 1))
    pin.addEventListener('click', () => {
      d.frozen = d.frozen === col + 1 ? 0 : col + 1
      renderTable(d, s)
    })
    th.append(label, sort, pin, grip)
    return th
  }

  function renderTable(d: Doc, s: Shown): void {
    const editable = d.editing && !s.cut
    const value = (row: number, col: number) => (d.edits.get(row) ?? s.rows[row])[col] ?? ''
    const [header = []] = s.rows
    const width = Math.max(header.length, 1)
    const limit = Math.max(0, Math.min(MAX_ROWS, Math.floor(MAX_CELLS / width)))
    // Original row indexes in display order: sorting and searching never change which row an edit is for.
    const order = viewOrder(s.rows, d.query, d.sort, (r) => d.edits.get(r) ?? s.rows[r]).slice(0, limit)
    const head = el('thead')
    const hr = el('tr')
    const index = el('th')
    index.textContent = '#'
    hr.append(index, ...header.map((_, c) => headerCell(d, s, cell('span', value(0, c), 0, c, editable), c)))
    head.append(hr)
    const tbody = el('tbody')
    for (const r of order) {
      const tr = el('tr')
      const n = el('td', 'n')
      n.textContent = String(r)
      tr.append(n, ...s.rows[r].map((_, c) => cell('td', value(r, c), r, c, editable)))
      tbody.append(tr)
    }
    const table = el('table')
    table.append(head, tbody)
    // Rules per column, not a class per cell: up to 200,000 cells.
    // Judged on the file's rows (with edits), not the filtered ones, so a search never flips alignment.
    const numeric = numericColumns(s.rows.slice(1, limit + 1).map((_, i) => d.edits.get(i + 1) ?? s.rows[i + 1]), width)
    layoutStyle.textContent = [
      ...numeric.map((c) => `tbody td:nth-child(${c + 2}) { text-align: right; font-variant-numeric: tabular-nums; }`),
      ...header.map((_, c) => {
        const hue = PALETTE[c % PALETTE.length]
        return `.rainbow tbody td:nth-child(${c + 2}) { color: color-mix(in srgb, ${hue} ${CELL_MIX}%, var(--orca-foreground)); }
.rainbow thead th:nth-child(${c + 2}) { box-shadow: inset 0 3px 0 ${hue}; }`
      })
    ].join('\n')
    displayRows = [0, ...order]
    scroll.replaceChildren(table)
    highlightMatches(table, d.query)
    applyWidths(d) // in the document, so frozen columns can be measured
    if (d.query) say(t.shownOf(order.length, Math.max(s.rows.length - 1, 0)) + (s.cut ? t.withinCut(limit) : ''), baseNote.warn)
    else say(baseNote.text, baseNote.warn)
  }

  /** Rows on screen (search and sort applied, edits included), header first. */
  function shownRows(): string[][] {
    const d = doc()
    if (!d || !shown || d.view !== 'table') return []
    const row = (r: number) => d.edits.get(r) ?? shown!.rows[r]
    const width = Math.max(shown.rows[0]?.length ?? 1, 1)
    const limit = Math.min(MAX_ROWS, Math.floor(MAX_CELLS / width))
    return [row(0) ?? [], ...viewOrder(shown.rows, d.query, d.sort, row).slice(0, limit).map(row)]
  }

  function copyShown(format: (rows: string[][]) => string): void {
    const rows = shownRows()
    if (rows.length === 0) return
    const cut = shown?.cut ? t.withinCut(Math.min(MAX_ROWS, Math.floor(MAX_CELLS / Math.max(shown.rows[0]?.length ?? 1, 1)))) : ''
    if (writeClipboard(format(rows))) say(t.copied(rows.length - 1) + cut)
    else say(t.copyFailed, true)
  }

  function openDetail(value: string): void {
    detailText.textContent = value
    detail.hidden = false
    detailClose.focus()
  }

  function renderText(d: Doc, s: Shown): void {
    const area = el('textarea')
    area.spellcheck = false
    area.value = d.editedText ?? s.decoded
    area.readOnly = !d.editing || d.bytes.length > MAX_TEXT_EDIT_BYTES || s.eol === null
    if (typeof Highlight !== 'undefined') CSS.highlights?.delete('search')
    area.addEventListener('input', () => {
      d.editedText = area.value
      markEdited()
    })
    scroll.replaceChildren(area)
  }

  /** "Looks garbled?" with the encodings that read the file cleanly, each previewing its first
   *  non-ASCII line, so the fix is one click instead of a hunt through a menu. Not while edits lock it. */
  function renderBanner(d: Doc, encoding: Encoding, broken: boolean): void {
    banner.hidden = !broken || d.bannerClosed || hasEdits(d)
    if (banner.hidden) return
    d.candidates ??= readableEncodings(d.bytes)
    const others = d.candidates.filter((c) => c.encoding !== encoding)
    banner.replaceChildren(
      ...garbledBanner(others, SHORT, {
        pick: (e) => {
          if (reread(d, 'encoding', e)) badge.focus() // the clicked button is gone
        },
        choose: () => {
          setDisclosure(save, saveMenu, false)
          setDisclosure(copy, copyMenu, false)
          setDisclosure(badge, settingsMenu, true)
          encodingSelect.focus()
        },
        dismiss: () => {
          d.bannerClosed = true
          banner.hidden = true
          keepSoon()
          badge.focus()
        }
      })
    )
  }

  /** Reads the file again with another encoding or separator; refused (with why) while edits lock
   *  it. Columns are read again, so old column numbers mean nothing: sort and widths reset. */
  function reread(d: Doc, key: 'encoding' | 'delimiter', value: string): boolean {
    if (hasEdits(d)) {
      say(t.lockedWhileDirty, true)
      return false
    }
    d[key] = value
    d.history = { undo: [], redo: [] } // its cells point into the old reading
    d.sort = null
    d.widths.clear()
    d.frozen = 0
    render()
    return true
  }

  function render(): void {
    const d = doc()
    if (!d) return
    const auto = d.encoding === 'auto'
    if (auto && d.detected === null) d.detected = detectEncoding(d.bytes, orca.locale)
    const encoding: Encoding = auto ? d.detected! : (d.encoding as Encoding)
    const decoded = decodeBytes(d.bytes, encoding)
    const broken = decoded.includes('�')
    badge.hidden = false
    encodingSelect.value = encoding
    renderBanner(d, encoding, broken)
    delimiterField.hidden = d.view === 'text'
    search.value = d.query

    if (d.view === 'table') {
      const found = detectDelimiter(decoded, d.fileType)
      const delimiter = d.delimiter === 'auto' || found.skip > 0 ? found.delimiter : d.delimiter
      delimiterSelect.value = delimiter
      const { rows, spans, truncated } = parseDelimited(decoded.slice(found.skip), delimiter, MAX_ROWS + 1)
      const width = Math.max(rows[0]?.length ?? 1, 1)
      const limit = Math.min(MAX_ROWS, Math.floor(MAX_CELLS / width))
      const cut = truncated || rows.length - 1 > limit
      shown = { encoding, decoded, rows, spans, skip: found.skip, delimiter, cut, eol: null }
      baseNote = { text: broken ? t.broken : cut ? t.cut(limit) : t.rows(Math.max(rows.length - 1, 0)), warn: broken }
      renderTable(d, shown)
    } else {
      shown = { encoding, decoded, rows: [], spans: [], skip: 0, delimiter: '', cut: false, eol: lineEnding(decoded) }
      baseNote = { text: broken ? t.broken : '', warn: broken }
      say(baseNote.text, baseNote.warn)
      renderText(d, shown)
    }
    refreshControls()
    keepSoon()
  }

  /** Points the toolbar at `docs[current]` (or the empty state) and draws it. */
  function refreshFileMenu(): void {
    fileSelect.replaceChildren(...docs.map((x, i) => new Option(`${x.dirty ? '● ' : ''}${x.name ?? `#${i + 1}`}`, String(i))))
    fileSelect.value = String(current)
  }

  function select(index: number): void {
    for (const x of docs) x.closeArmed = false // a close press only counts on the file it was made on
    clearTimeout(searchTimer)
    detail.hidden = true
    typing = null
    current = index
    const d = doc()
    refreshFileMenu()
    fileSelect.hidden = docs.length < 2
    name.textContent = docs.length === 1 ? (d?.name ?? '') : ''
    close.hidden = !picker || !d
    if (!d) {
      shown = null
      badge.textContent = ''
      badge.hidden = true
      modified.textContent = ''
      save.className = ''
      banner.hidden = true
      edit.hidden = true
      saveOriginal.hidden = true
      saveUtf8.hidden = true
      save.hidden = true
      search.hidden = true
      copy.hidden = true
      jump.hidden = true
      problem = null
      keepSoon()
      setDisclosure(badge, settingsMenu, false)
      setDisclosure(save, saveMenu, false)
      say('')
      scroll.replaceChildren(hint)
      return
    }
    render()
  }

  function add(bytes: Uint8Array, fileType: string, fileName?: string): void {
    // The same file again moves to it instead of opening a second copy. A file of the same name with
    // other content (re-exported, or from another folder) replaces an unedited copy, else opens beside it.
    const same = docs.findIndex((d) => d.name === fileName)
    if (same >= 0 && sameBytes(docs[same].bytes, bytes)) return select(same)
    if (same >= 0 && !hasEdits(docs[same])) {
      docs[same] = newDoc(bytes, fileType, fileName)
      return select(same)
    }
    if (docs.length >= MAX_FILES) return say(t.tooMany(MAX_FILES), true)
    docs.push(newDoc(bytes, fileType, fileName))
    select(docs.length - 1)
  }

  /** The tab editor shows exactly one document; Orca sends it again when the file changes. */
  function show(bytes: Uint8Array, fileType: string, fileName?: string): void {
    const d = doc()
    if (d && hasEdits(d)) {
      // The file changed outside while the person has edits: keep theirs and say so.
      return say(t.externalChange, true)
    }
    docs.splice(0, docs.length, newDoc(bytes, fileType, fileName))
    select(0)
  }

  /** A pick that would reinterpret edited text is undone, with the reason. */
  function lockedChange(selectEl: HTMLSelectElement, key: 'encoding' | 'delimiter'): void {
    const d = doc()
    if (d && !reread(d, key, selectEl.value)) selectEl.value = d[key]
  }

  fileSelect.addEventListener('change', () => select(Number(fileSelect.value)))
  search.addEventListener('input', () => {
    clearTimeout(searchTimer)
    const d = doc()
    const value = search.value
    // ponytail: redraws up to 5,000 rows per search; debounced so typing stays smooth.
    searchTimer = setTimeout(() => {
      if (!d || doc() !== d || !shown || d.view !== 'table') return
      d.query = value
      renderTable(d, shown)
    }, 150)
  })
  copy.addEventListener('click', () => {
    setDisclosure(save, saveMenu, false)
    setDisclosure(badge, settingsMenu, false)
    setDisclosure(copy, copyMenu, copyMenu.hidden)
  })
  detailCopy.addEventListener('click', () => {
    const ok = writeClipboard(detailText.textContent ?? '')
    say(ok ? t.copied(1) : t.copyFailed, !ok)
  })
  detailClose.addEventListener('click', () => {
    detail.hidden = true
  })
  encodingSelect.addEventListener('change', () => lockedChange(encodingSelect, 'encoding'))
  delimiterSelect.addEventListener('change', () => lockedChange(delimiterSelect, 'delimiter'))
  badge.addEventListener('click', () => {
    setDisclosure(save, saveMenu, false)
    setDisclosure(badge, settingsMenu, settingsMenu.hidden)
  })
  save.addEventListener('click', () => {
    setDisclosure(badge, settingsMenu, false)
    setDisclosure(save, saveMenu, saveMenu.hidden)
  })
  detectAgain.addEventListener('click', () => {
    const d = doc()
    if (!d || hasEdits(d)) return
    d.encoding = 'auto'
    d.detected = null
    setDisclosure(badge, settingsMenu, false)
    reread(d, 'delimiter', 'auto')
  })
  document.addEventListener('click', (event) => {
    const target = event.target as Node | null
    if (target && !settingsWrap.contains(target)) setDisclosure(badge, settingsMenu, false)
    if (target && !saveWrap.contains(target)) setDisclosure(save, saveMenu, false)
    if (target && !copyWrap.contains(target)) setDisclosure(copy, copyMenu, false)
  })
  colors.addEventListener('change', () => document.body.classList.toggle('rainbow', colors.checked))
  // ⌘S / Ctrl+S saves in the original encoding; when that is refused the save menu opens to say why.
  document.addEventListener('keydown', (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing) return
    if (event.code !== 'KeyS' && event.key.toLowerCase() !== 's') return
    if (!doc() || save.hidden || !detail.hidden) return
    event.preventDefault()
    refreshControls() // typing may have changed what can be saved within the last 200 ms
    if (isOff(saveOriginal)) {
      setDisclosure(badge, settingsMenu, false)
      setDisclosure(copy, copyMenu, false)
      setDisclosure(save, saveMenu, true)
      saveOriginal.focus() // shows its tooltip: why it cannot save
    } else saveOriginal.click()
  })
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    setDisclosure(badge, settingsMenu, false)
    setDisclosure(save, saveMenu, false)
    setDisclosure(copy, copyMenu, false)
    detail.hidden = true
  })
  // ⌘Z / Ctrl+Z undoes the last finished cell edit, ⌘⇧Z / Ctrl+Y redoes it. While a cell has unfinished
  // typing, or focus is in a text field, the browser's own undo handles the keys.
  document.addEventListener('keydown', (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return
    const z = event.code === 'KeyZ' || event.key.toLowerCase() === 'z'
    const y = event.code === 'KeyY' || event.key.toLowerCase() === 'y'
    if (!z && !(y && !event.shiftKey)) return
    const d = doc()
    if (!d || !shown || d.view !== 'table' || !d.editing || !detail.hidden) return
    const active = document.activeElement
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return
    if (typing && typing.node.textContent !== typing.start) return
    event.preventDefault()
    const change = step(d.history, d.edits, shown.rows, y || event.shiftKey)
    if (!change) return
    typing = null
    const value = (d.edits.get(change.row) ?? shown.rows[change.row])[change.col] ?? ''
    const node = cellAt(change.row, change.col)
    // Redraw only when the cell is not drawn or its new value could move it (search, sort): 5,000 rows.
    if (node?.isContentEditable && !d.query && !d.sort) {
      node.textContent = value
      node.classList.toggle('changed', value !== (shown.rows[change.row]?.[change.col] ?? ''))
      markEdited()
    } else {
      markEdited()
      renderTable(d, shown)
    }
    reveal(change.row, change.col)
  })
  jump.addEventListener('click', () => {
    if (!problem) return
    if ('text' in problem) {
      const area = scroll.querySelector('textarea')
      const at = area?.value.indexOf(problem.text) ?? -1
      if (!area || at < 0) return
      area.focus()
      area.setSelectionRange(at, at + problem.text.length)
    } else reveal(problem.row, problem.col)
  })

  edit.addEventListener('click', () => {
    const d = doc()
    if (!d || isOff(edit)) return
    d.editing = !d.editing
    render()
  })

  /** Closes the shown file only; its bytes and edits leave memory. Unsaved edits need a second press. */
  close.addEventListener('click', () => {
    const d = doc()
    if (!d) return
    if (d.dirty && !d.closeArmed) {
      d.closeArmed = true
      return say(t.closeDirty, true)
    }
    docs.splice(current, 1)
    select(Math.min(current, docs.length - 1))
  })

  async function saveAs(data: Uint8Array, suffix: string): Promise<void> {
    const d = doc()
    if (!d) return
    const version = d.version
    const base = d.name?.replace(/\.[^.]+$/, '') ?? 'file'
    const ext = d.name?.includes('.') ? d.name.split('.').pop()! : d.fileType
    try {
      const result = await orca.files?.saveAs({
        suggestedName: `${base}.${suffix}.${ext}`,
        mimeType: d.view === 'table' ? (ext === 'tsv' ? 'text/tab-separated-values' : 'text/csv') : 'text/plain',
        data
      })
      if (result?.status === 'saved') {
        // Edits typed while the dialog was open are not in the saved bytes: they stay "modified".
        if (d.version === version) d.dirty = false
        d.closeArmed = false
        refreshFileMenu()
        if (doc() === d) refreshControls()
        say(t.saved)
      }
    } catch (error) {
      say(`${t.failed}: ${error instanceof Error ? error.message : String(error)}`, true)
    }
  }

  // Neither button can write the original: the plugin never learns its path, the save dialog decides.
  saveOriginal.addEventListener('click', () => {
    const d = doc()
    if (!d || !shown || isOff(saveOriginal)) return
    setDisclosure(save, saveMenu, false)
    if (!hasEdits(d)) return void saveAs(d.bytes, 'copy') // byte-exact copy, nothing re-encoded
    const result = encodeForSave(currentText(), shown.encoding, d.bytes)
    if (!result.ok) {
      return say(result.unencodable.length ? t.cannotEncode(SHORT[shown.encoding], result.unencodable.map(visible), whereIs(currentText(), result.unencodable[0])) : t.roundTrip, true)
    }
    void saveAs(result.bytes!, d.dirty ? 'edited' : 'copy')
  })
  saveUtf8.addEventListener('click', () => {
    const d = doc()
    if (!d || isOff(saveUtf8)) return
    setDisclosure(save, saveMenu, false)
    // Excel needs the BOM to read a UTF-8 CSV; in a script, JSON or source file it breaks things.
    const bom = d.view === 'table' || [0xef, 0xbb, 0xbf].every((b, i) => d.bytes[i] === b)
    const text = currentText()
    void saveAs(bom ? encodeUtf8WithBom(text) : new TextEncoder().encode(text), 'utf8')
  })

  const start = el('div', 'group start')
  if (picker) {
    const input = el('input')
    input.type = 'file'
    input.multiple = true
    input.hidden = true
    const open = el('button')
    open.textContent = t.open
    open.addEventListener('click', () => input.click())
    const load = async (files: FileList | null | undefined) => {
      for (const file of Array.from(files ?? [])) {
        try {
          const ext = file.name.includes('.') ? file.name.split('.').pop()! : 'txt'
          add(new Uint8Array(await file.arrayBuffer()), ext, file.name)
        } catch (error) {
          say(`${t.failed}: ${file.name} (${error instanceof Error ? error.message : String(error)})`, true)
        }
      }
    }
    input.addEventListener('change', () => {
      void load(input.files).finally(() => {
        input.value = '' // picking the same files again still fires `change`
      })
    })
    document.addEventListener('dragover', (e) => {
      e.preventDefault()
      document.body.classList.add('dragging')
    })
    document.addEventListener('dragleave', () => document.body.classList.remove('dragging'))
    document.addEventListener('drop', (e) => {
      e.preventDefault()
      document.body.classList.remove('dragging')
      void load(e.dataTransfer?.files)
    })
    start.append(open, input)
    scroll.append(hint)
  }

  start.append(name, fileSelect, close, settingsWrap, search)
  const end = el('div', 'group end')
  end.append(copyWrap, editWrap, modified, saveWrap)
  bar.append(start, end)
  document.head.append(columnStyle, layoutStyle, freezeStyle)
  document.body.classList.add('rainbow')
  document.body.append(bar, banner, scroll, status, detail)
  if (picker) bringBack()
  return { show }

  // The panel (only it has `picker`) keeps its open files across Orca rebuilding its frame; the tab
  // editor needs nothing kept, Orca sends it the document again.
  function keepSoon(): void {
    if (!picker) return
    clearTimeout(keepTimer)
    keepTimer = setTimeout(keepNow, SAVE_STATE_MS)
  }
  function keepNow(): void {
    clearTimeout(keepTimer)
    try {
      const left = persist(localStorage, docs, current)
      if (left !== leftOut && left > 0) say(t.notKept(left), true)
      leftOut = left
    } catch (error) {
      say(`${t.failed}: ${error instanceof Error ? error.message : String(error)}`, true)
    }
  }
  function bringBack(): void {
    addEventListener('pagehide', keepNow)
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && keepNow())
    try {
      const saved = restore(localStorage)
      if (!saved) return
      docs.push(...saved.docs)
      select(saved.current)
      say(t.restored(docs.length))
    } catch (error) {
      // Whatever was kept cannot be shown: start empty rather than write it back on every rebuild.
      docs.length = 0
      select(-1)
      say(`${t.failed}: ${error instanceof Error ? error.message : String(error)}`, true)
    }
  }
}
