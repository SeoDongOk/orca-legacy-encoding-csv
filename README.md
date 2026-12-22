# Legacy Encoding CSV

Open CSV, TSV and text or source files saved in a legacy code page inside Orca — CSV as a table, other files as text — edit them if you want, and save a copy in the original encoding or as UTF-8.

Excel's plain "CSV" format uses the system code page of the Windows it ran on, so files from colleagues, banks or open-data portals often arrive as CP949 (Korean), Shift_JIS (Japanese), GBK/GB18030 or Big5 (Chinese), Windows-1252 (Western Europe) or Windows-1251 (Cyrillic). Orca opens text as UTF-8, so these show broken characters.

엑셀(Windows)이 "CSV로 저장"한 파일은 그 나라 기본 코드 페이지(한국은 CP949)로 저장돼서 Orca에서 열면 깨집니다. 이 플러그인은 그 파일을 표로(그 밖의 텍스트·소스 파일은 텍스트로) 보여 주고, 편집한 뒤 원래 인코딩 그대로 또는 UTF-8 사본으로 저장합니다.

## What it does

- **Detects the encoding**: valid UTF-8 (with or without BOM) stays UTF-8. Otherwise it looks for scripts only one code page produces (Hangul → CP949, kana → Shift_JIS, clean Cyrillic → Windows-1251), then for everyday Han characters (each CJK standard keeps them in one block: GB2312 level 1, Big5 常用字, JIS level 1, decoded at runtime with no data file), then falls back to the Excel code page of your Orca language. Legacy code pages overlap byte-wise, so a strict decode alone cannot tell them apart.
- **UTF-16** files (Excel "Unicode Text") are recognized by their BOM.
- **Garbled? One click**: when characters cannot be read, a bar offers the encodings that read the file cleanly, each previewing its first non-ASCII line, so you pick the one that reads right.
- **Switch manually** from the encoding button (▾) in the toolbar: UTF-8, CP949, Shift_JIS, GB18030, Big5, Windows-1252, Windows-1251, UTF-16 LE/BE.
- **Separator**: a `sep=;` first line wins; otherwise the most common of `,` `;` and tab in the first line (Excel in much of Europe and Russia writes `;`). `.tsv` uses tab. Switchable in the toolbar.
- **RFC 4180 CSV**: quoted fields, `""` escapes, newlines inside quotes, CRLF, LF and lone CR line ends.
- **Text files too**: files that are not CSV/TSV (`.txt`, `.cs`, `.ini`, …) open as plain text with the same detection.
- **Edit mode** (off by default, **Edit** / **Done**): edit table cells or the text. Keys work as in a spreadsheet: **Enter** goes to the cell below, **Tab** / **Shift+Tab** to the next or previous cell (its text selected, so typing replaces it), **Esc** drops what you typed in the cell, **Shift+Enter** adds a line break. **⌘Z / Ctrl+Z** undoes the last cell edit and **⌘⇧Z / Ctrl+Y** redoes it (while you are still typing in a cell, the usual text undo applies); undoing every edit unlocks the encoding again. Changed cells are marked, and the toolbar counts them (typing a value back removes the mark). **⌘S / Ctrl+S** saves in the original encoding, or opens the save menu to say why it cannot. Only edited rows are rewritten; untouched rows keep their exact bytes, quotes and line endings. A text file keeps its CRLF/LF/CR line endings; files that mix them cannot be edited.
- **Save in the original encoding**: writes the edited text back in CP949, Shift_JIS, … The button turns off, with a tooltip naming the characters, when something cannot be written in that code page (an emoji in CP949, say) or the original had unreadable bytes. The bytes are decoded again before saving and must match what you see. Without edits it saves a byte-exact copy.
- **Save as UTF-8**: CSV/TSV get a UTF-8 BOM so Excel opens them correctly; text files get no BOM unless the original had one (a BOM breaks scripts and JSON).
- **The original file is never written**: every save goes through the save dialog to a new file. Such files often come from other teams (payouts, settlements).
- While a file has edits its encoding and separator are locked (🔒 on the encoding button), so the edits are never re-read another way.
- **Search, sort, resize**: a search box keeps the rows that contain the text (any cell, case ignored) and highlights the matches. The arrow in each header sorts ascending, descending, then back to file order; numbers sort as numbers. Sorting and searching only change what is shown: the file keeps its row order, edits stay on their row, and the `#` column shows the row's place in the file. Drag a header's right edge to resize a column, double-click it to reset.
- **Whole value**: double-click a cell (outside edit mode) to see all of it, including cells cut at 2,000 characters, and copy it.
- **Copy**: the rows shown (after search and sort, with edits) as TSV for a spreadsheet, a Markdown table, or CSV.
- When a character cannot be saved in the original encoding, the tooltip names it and where it first appears (row and column in a table, line in text), and **Go to the first one** in the status bar jumps there (clearing a search that hides it).
- **Readable tables**: each column gets its own color (turn it off in the encoding menu), numeric columns align right, rows are striped, long cells are cut at 40 characters wide with an ellipsis (double-click for the whole value), and the `#` column stays in view when scrolling sideways.
- **Freeze columns** (as Excel's freeze panes): the 📌 in a header keeps every column up to it in view when scrolling sideways; press it again to unfreeze.
- **Survives the panel being rebuilt**: Orca rebuilds a sidebar panel when the sidebar closes, another sidebar tab opens, or you visit Settings or change the theme. The panel brings back its open files, edits, undo history and view (search, sort, widths, frozen columns) and says so in the status bar.
- No network, no dependencies (the platform `TextDecoder`), no extra capabilities.
- **Large files**: detection reads a 64 KiB window, parsing stops after the rows it draws (5,000, fewer for very wide files), and long cells are cut at 2,000 characters. A 52 MB CP949 file detects in about 3 ms and parses in about 5 ms (Node, Apple silicon). Characters that cannot be read in the chosen encoding raise a warning.

### Known limits

- **Kept on disk while open**: to survive a rebuilt panel, the open files (their bytes) and edits are kept in the panel's local storage, in Orca's profile folder. They are removed when you close the last file; when the panel next opens (even after an Orca restart) anything older than 12 hours is dropped. Until then they stay on disk, so close files with sensitive data when you are done. Files too large for the storage (a few MB) are not kept, and the status bar says so. Two Orca windows share that storage: the last panel to change wins.
- Very short text written only in Han characters (a few cells) can tie between Chinese and Japanese; it then follows your Orca language. Pick the encoding in the toolbar if needed.
- Other code pages (Thai, Vietnamese, Greek, Turkish, Arabic, Hebrew, Central European, EUC-JP) are not offered yet.
- Encoders follow the WHATWG tables built at runtime from the platform decoder (no data file). Big5 writes the standard code for characters it has twice (十 → A4 51), Shift_JIS writes IBM extensions in FA–FC, GB18030 writes four-byte characters (emoji, rare Han).
- Editing is off for tables shown in part (over 5,000 rows) and text files over 5 MB.
- The tab editor's save dialog suggests a generic name: the editor API does not expose the original file name.

## Use

Open the **Legacy CSV** panel in Orca's right sidebar, then press **Open file** or drop files on it. Pick or drop several at once; a menu in the toolbar switches between them (up to 20), and **Close** closes the one shown. Each file keeps its own encoding and separator choice.

Why a panel: Orca reads text files as UTF-8 before a plugin sees them, so a tab editor never gets a legacy-encoded CSV's original bytes. A file you pick or drop in the panel arrives as raw bytes. The plugin also registers a **CSV (legacy encoding)** tab editor; today Orca gives it raw bytes only for files it treats as binary (UTF-16), and it will work for every file once Orca passes text files' bytes to bytes editors.

## Develop

```sh
orca plugin test .        # detection, parser, encoder, edit, undo, key and storage tests
orca plugin check .
orca plugin dev watch .   # needs approval: prints the access and the --approve fingerprint
```

`examples/` holds synthetic sample files in each encoding. Do not add real business data there.
