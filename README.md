# Legacy Encoding CSV

Open CSV and TSV files that Windows Excel saved in a legacy code page as a readable table inside Orca, and save a UTF-8 copy.

Excel's plain "CSV" format uses the system code page of the Windows it ran on, so files from colleagues, banks or open-data portals often arrive as CP949 (Korean), Shift_JIS (Japanese), GBK/GB18030 or Big5 (Chinese), Windows-1252 (Western Europe) or Windows-1251 (Cyrillic). Orca opens text as UTF-8, so these show broken characters.

엑셀(Windows)이 "CSV로 저장"한 파일은 그 나라 기본 코드 페이지(한국은 CP949)로 저장돼서 Orca에서 열면 깨집니다. 이 플러그인은 그 파일을 표로 보여 주고 UTF-8 사본으로 저장합니다.

## What it does

- **Detects the encoding**: valid UTF-8 (with or without BOM) stays UTF-8. Otherwise it looks for scripts only one code page produces (Hangul → CP949, kana → Shift_JIS, clean Cyrillic → Windows-1251), then for everyday Han characters (each CJK standard keeps them in one block: GB2312 level 1, Big5 常用字, JIS level 1, decoded at runtime with no data file), then falls back to the Excel code page of your Orca language. Legacy code pages overlap byte-wise, so a strict decode alone cannot tell them apart.
- **UTF-16** files (Excel "Unicode Text") are recognized by their BOM.
- **Switch manually** from the toolbar: UTF-8, CP949, Shift_JIS, GB18030, Big5, Windows-1252, Windows-1251, UTF-16 LE/BE.
- **Separator**: a `sep=;` first line wins; otherwise the most common of `,` `;` and tab in the first line (Excel in much of Europe and Russia writes `;`). `.tsv` uses tab. Switchable in the toolbar.
- **RFC 4180 CSV**: quoted fields, `""` escapes, newlines inside quotes, CRLF, LF and lone CR line ends.
- **Save as UTF-8**: writes a new file with a UTF-8 BOM, so Excel still opens it correctly.
- **Read-only**: the original file is never changed. Such files often come from other teams (payouts, settlements).
- No network, no dependencies (the platform `TextDecoder`), no extra capabilities.
- **Large files**: detection reads a 64 KiB window, parsing stops after the rows it draws (5,000, fewer for very wide files), and long cells are cut at 2,000 characters. A 52 MB CP949 file detects in about 3 ms and parses in about 5 ms (Node, Apple silicon). Characters that cannot be read in the chosen encoding raise a warning.

### Known limits

- Very short text written only in Han characters (a few cells) can tie between Chinese and Japanese; it then follows your Orca language. Pick the encoding in the toolbar if needed.
- Other code pages (Thai, Vietnamese, Greek, Turkish, Arabic, Hebrew, Central European, EUC-JP) are not offered yet.
- The save dialog suggests `utf8.csv`: the editor API does not expose the original file name.

## Use

Open the **Legacy CSV** panel in Orca's right sidebar, then press **Open CSV** or drop files on it. Pick or drop several at once; a menu in the toolbar switches between them (up to 20), and **Close** closes the one shown. Each file keeps its own encoding and separator choice.

Why a panel: Orca reads text files as UTF-8 before a plugin sees them, so a tab editor never gets a legacy-encoded CSV's original bytes. A file you pick or drop in the panel arrives as raw bytes. The plugin also registers a **CSV (legacy encoding)** tab editor; today Orca gives it raw bytes only for files it treats as binary (UTF-16), and it will work for every file once Orca passes text files' bytes to bytes editors.

## Develop

```sh
orca plugin test .        # encoding detection + CSV parser tests
orca plugin check .
orca plugin dev watch .   # needs approval: prints the access and the --approve fingerprint
```

`examples/` holds synthetic sample files in each encoding. Do not add real business data there.
