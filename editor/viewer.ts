import { detectDelimiter, parseDelimited } from './csv'
import { decodeBytes, detectEncoding, ENCODINGS, encodeUtf8WithBom, type Encoding } from './decode'

const LABELS: Record<Encoding, string> = {
  'utf-8': 'UTF-8',
  'euc-kr': 'CP949 / EUC-KR (한국어)',
  shift_jis: 'Shift_JIS / CP932 (日本語)',
  gb18030: 'GB18030 / GBK (简体中文)',
  big5: 'Big5 (繁體中文)',
  'windows-1252': 'Windows-1252 (Western)',
  'windows-1251': 'Windows-1251 (Кириллица)',
  'utf-16le': 'UTF-16 LE',
  'utf-16be': 'UTF-16 BE'
}
const DELIMITERS: Record<string, string> = { ',': ', (comma)', ';': '; (semicolon)', '\t': 'Tab' }

// ponytail: draws at most this many rows and cells; virtual scrolling if people open bigger files here.
const MAX_ROWS = 5000
const MAX_CELLS = 200_000
const MAX_CELL_CHARS = 2000

const ko = orca.locale.toLowerCase().startsWith('ko')
const t = ko
  ? {
      auto: '자동 감지',
      detected: '자동 감지',
      save: 'UTF-8로 저장',
      open: 'CSV 열기',
      close: '닫기',
      tooMany: (n: number) => `한 번에 ${n}개까지 열 수 있습니다. 하나를 닫고 다시 여세요.`,
      drop: 'CSV·TSV 파일을 여기에 끌어다 놓거나 "CSV 열기"를 누르세요. 원본 파일은 바꾸지 않습니다.',
      rows: (n: number) => `${n.toLocaleString()}행`,
      cut: (n: number) => `처음 ${n.toLocaleString()}행만 표시`,
      saved: 'UTF-8 사본을 저장했습니다. 원본은 그대로입니다.',
      failed: '실패',
      broken: '읽지 못한 문자가 있습니다. 인코딩을 바꿔 보세요.'
    }
  : {
      auto: 'Auto-detect',
      detected: 'detected',
      save: 'Save as UTF-8',
      open: 'Open CSV',
      close: 'Close',
      tooMany: (n: number) => `Up to ${n} files at once. Close one and try again.`,
      drop: 'Drop a CSV or TSV file here, or press "Open CSV". The original file is never changed.',
      rows: (n: number) => `${n.toLocaleString()} rows`,
      cut: (n: number) => `Showing the first ${n.toLocaleString()} rows`,
      saved: 'Saved a UTF-8 copy. The original file is unchanged.',
      failed: 'Failed',
      broken: 'Some characters could not be read. Try another encoding.'
    }

const STYLE = `
  html, body { height: 100%; margin: 0; }
  body { display: flex; flex-direction: column; font: 13px var(--orca-font-sans);
         color: var(--orca-foreground); background: var(--orca-background); }
  .bar { flex: none; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 6px 10px;
         background: var(--orca-card); border-bottom: 1px solid var(--orca-border); }
  .badge { padding: 2px 8px; border-radius: var(--orca-radius); background: var(--orca-secondary);
           color: var(--orca-secondary-foreground); }
  .badge:empty, .name:empty, button[hidden] { display: none; }
  .name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 40ch; }
  .note { color: var(--orca-muted-foreground); margin-left: auto; }
  .note.warn { color: var(--orca-destructive); }
  select, button { font: inherit; color: var(--orca-foreground); background: var(--orca-input);
                   border: 1px solid var(--orca-border); border-radius: var(--orca-radius); padding: 2px 8px; }
  button { cursor: pointer; }
  button:disabled { cursor: default; opacity: 0.5; }
  .scroll { flex: 1; overflow: auto; }
  .hint { margin: 16px; padding: 24px; border: 1px dashed var(--orca-border); border-radius: var(--orca-radius);
          color: var(--orca-muted-foreground); text-align: center; }
  body.dragging .scroll { outline: 2px dashed var(--orca-ring); outline-offset: -6px; }
  table { border-collapse: separate; border-spacing: 0; font-family: var(--orca-font-mono); }
  th, td { border-right: 1px solid var(--orca-border); border-bottom: 1px solid var(--orca-border);
           padding: 3px 8px; white-space: pre; vertical-align: top; }
  thead th { position: sticky; top: 0; background: var(--orca-muted); text-align: left; }
  td.n { color: var(--orca-muted-foreground); text-align: right; }`

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string) => {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  return node
}

function cell(tag: 'th' | 'td', value: string, cls?: string): HTMLElement {
  const node = el(tag, cls)
  // never innerHTML: cells are untrusted file data
  node.textContent = value.length > MAX_CELL_CHARS ? `${value.slice(0, MAX_CELL_CHARS)}…` : value
  return node
}

export type Viewer = {
  /** Shows a file's raw bytes. `name` (when known) names the UTF-8 copy. */
  show(bytes: Uint8Array, fileType: string, name?: string): void
}

/** One opened file and the person's picks for it, kept while they switch between files. */
type Doc = {
  bytes: Uint8Array
  fileType: string
  name?: string
  encoding: string // 'auto' or an Encoding
  delimiter: string // 'auto' or a delimiter
  detected: Encoding | null
}

// ponytail: every opened file stays in memory until closed; cap it so a mass drop cannot exhaust the frame.
const MAX_FILES = 20

/** The toolbar and table both the tab editor and the sidebar panel use. `picker` adds an Open
 *  button and drag-and-drop for one or more files: a file the person picks reaches the frame as
 *  raw bytes, which Orca's own text read (UTF-8 only) does not give a custom editor. */
export function createViewer({ picker = false }: { picker?: boolean } = {}): Viewer {
  const style = el('style')
  style.textContent = STYLE
  document.head.append(style)

  const bar = el('div', 'bar')
  const name = el('span', 'name')
  const fileSelect = el('select')
  fileSelect.hidden = true
  const badge = el('span', 'badge')
  const encodingSelect = el('select')
  encodingSelect.append(new Option(t.auto, 'auto'), ...ENCODINGS.map((e) => new Option(LABELS[e], e)))
  const delimiterSelect = el('select')
  delimiterSelect.append(new Option(t.auto, 'auto'), ...Object.entries(DELIMITERS).map(([v, l]) => new Option(l, v)))
  const close = el('button')
  close.textContent = t.close
  close.hidden = true
  const save = el('button')
  save.textContent = t.save
  save.disabled = true
  const note = el('span', 'note')
  const scroll = el('div', 'scroll')
  const table = el('table')
  const hint = el('div', 'hint')
  hint.textContent = t.drop

  const docs: Doc[] = []
  let current = -1
  let text = '' // decoded text of the current file, what "Save as UTF-8" writes

  function render(): void {
    const doc = docs[current]
    if (!doc) return
    const auto = doc.encoding === 'auto'
    if (auto && doc.detected === null) doc.detected = detectEncoding(doc.bytes, orca.locale)
    const encoding: Encoding = auto ? doc.detected! : (doc.encoding as Encoding)
    text = decodeBytes(doc.bytes, encoding)
    badge.textContent = `${LABELS[encoding]}${auto ? ` · ${t.detected}` : ''}`

    const found = detectDelimiter(text, doc.fileType)
    const delimiter = doc.delimiter === 'auto' ? found.delimiter : doc.delimiter
    const { rows, truncated } = parseDelimited(text.slice(found.skip), delimiter, MAX_ROWS + 1)
    const [header = [], ...body] = rows
    const width = Math.max(header.length, 1)
    const shown = body.slice(0, Math.min(MAX_ROWS, Math.floor(MAX_CELLS / width)))
    const cut = truncated || shown.length < body.length

    const broken = text.includes('\uFFFD')
    note.className = broken ? 'note warn' : 'note'
    note.textContent = broken ? t.broken : cut ? t.cut(shown.length) : t.rows(body.length)

    const head = el('thead')
    const hr = el('tr')
    hr.append(cell('th', '#'), ...header.map((h) => cell('th', h)))
    head.append(hr)
    const tbody = el('tbody')
    shown.forEach((r, i) => {
      const tr = el('tr')
      tr.append(cell('td', String(i + 1), 'n'), ...r.map((v) => cell('td', v)))
      tbody.append(tr)
    })
    table.replaceChildren(head, tbody)
    scroll.replaceChildren(table)
  }

  /** Points the toolbar at `docs[current]` (or the empty state) and draws it. */
  function select(index: number): void {
    current = index
    const doc = docs[current]
    fileSelect.replaceChildren(...docs.map((d, i) => new Option(d.name ?? `#${i + 1}`, String(i))))
    fileSelect.value = String(current)
    fileSelect.hidden = docs.length < 2
    name.textContent = docs.length === 1 ? (doc?.name ?? '') : ''
    close.hidden = !picker || !doc
    save.disabled = !doc || !orca.files
    if (!doc) {
      text = ''
      badge.textContent = ''
      note.textContent = ''
      note.className = 'note'
      encodingSelect.value = 'auto'
      delimiterSelect.value = 'auto'
      scroll.replaceChildren(hint)
      return
    }
    encodingSelect.value = doc.encoding
    delimiterSelect.value = doc.delimiter
    render()
  }

  function add(bytes: Uint8Array, fileType: string, fileName?: string): void {
    // The same file again (name and size) moves to it instead of opening a second copy.
    const same = docs.findIndex((d) => d.name === fileName && d.bytes.length === bytes.length)
    if (same >= 0) {
      docs[same] = { ...docs[same], bytes, detected: null }
      return select(same)
    }
    if (docs.length >= MAX_FILES) {
      note.className = 'note warn'
      note.textContent = t.tooMany(MAX_FILES)
      return
    }
    docs.push({ bytes, fileType: fileType.toLowerCase(), name: fileName, encoding: 'auto', delimiter: 'auto', detected: null })
    select(docs.length - 1)
  }

  /** The tab editor shows exactly one document; Orca sends it again when the file changes. */
  function show(bytes: Uint8Array, fileType: string, fileName?: string): void {
    docs.splice(0, docs.length, { bytes, fileType: fileType.toLowerCase(), name: fileName, encoding: encodingSelect.value, delimiter: delimiterSelect.value, detected: null })
    select(0)
  }

  fileSelect.addEventListener('change', () => select(Number(fileSelect.value)))
  encodingSelect.addEventListener('change', () => {
    if (docs[current]) docs[current].encoding = encodingSelect.value
    render()
  })
  delimiterSelect.addEventListener('change', () => {
    if (docs[current]) docs[current].delimiter = delimiterSelect.value
    render()
  })
  /** Closes the shown file only; its bytes leave memory. The next one (or the empty state) shows. */
  close.addEventListener('click', () => {
    if (!docs[current]) return
    docs.splice(current, 1)
    select(Math.min(current, docs.length - 1))
  })
  save.addEventListener('click', async () => {
    // Read-only by design: the original (often a money file from another team) is never rewritten.
    const doc = docs[current]
    if (!doc) return
    const base = doc.name?.replace(/\.[^.]+$/, '') ?? 'utf8'
    const ext = doc.fileType === 'tsv' ? 'tsv' : 'csv'
    try {
      const result = await orca.files?.saveAs({
        suggestedName: doc.name ? `${base}.utf8.${ext}` : `utf8.${ext}`,
        mimeType: ext === 'tsv' ? 'text/tab-separated-values' : 'text/csv',
        data: encodeUtf8WithBom(text)
      })
      if (result?.status === 'saved') {
        note.className = 'note'
        note.textContent = t.saved
      }
    } catch (error) {
      note.className = 'note warn'
      note.textContent = `${t.failed}: ${error instanceof Error ? error.message : String(error)}`
    }
  })

  if (picker) {
    const input = el('input')
    input.type = 'file'
    input.accept = '.csv,.tsv,.txt'
    input.multiple = true
    input.hidden = true
    const open = el('button')
    open.textContent = t.open
    open.addEventListener('click', () => input.click())
    const load = async (files: FileList | null | undefined) => {
      for (const file of Array.from(files ?? [])) {
        try {
          add(new Uint8Array(await file.arrayBuffer()), file.name.split('.').pop() ?? 'csv', file.name)
        } catch (error) {
          note.className = 'note warn'
          note.textContent = `${t.failed}: ${file.name} (${error instanceof Error ? error.message : String(error)})`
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
    bar.append(open, input)
    scroll.append(hint)
  }

  bar.append(name, fileSelect, close, badge, encodingSelect, delimiterSelect, save, note)
  document.body.append(bar, scroll)
  return { show }
}
