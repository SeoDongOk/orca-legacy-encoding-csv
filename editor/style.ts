// The viewer's CSS, on Orca's theme variables.
export const STYLE = `
  html, body { height: 100%; margin: 0; }
  body { display: flex; flex-direction: column; font: 13px var(--orca-font-sans);
         color: var(--orca-foreground); background: var(--orca-background); }
  .bar { flex: none; display: flex; flex-wrap: wrap; gap: 6px 16px; align-items: center; justify-content: space-between;
         padding: 6px 10px; background: var(--orca-card); border-bottom: 1px solid var(--orca-border); }
  .group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-width: 0; }
  .group.start { flex: 1 1 auto; flex-wrap: nowrap; }
  .group.start > * { flex-shrink: 0; }
  .group.start > .name, .group.start > .search { flex-shrink: 1; min-width: 6ch; }
  .group.end { margin-left: auto; }
  .badge { padding: 2px 8px; border-radius: var(--orca-radius); background: var(--orca-secondary);
           color: var(--orca-secondary-foreground); font-weight: 600; }
  .badge::after { content: ' ▾'; opacity: 0.7; }
  .badge:empty, .name:empty, .modified:empty, button[hidden], select[hidden] { display: none; }
  .name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 40ch; }
  .modified { color: var(--orca-primary); }
  .status { flex: none; min-height: 1.5em; padding: 3px 10px; border-top: 1px solid var(--orca-border);
            background: var(--orca-card); font-size: 12px; }
  .note { color: var(--orca-muted-foreground); }
  .note.warn { color: var(--orca-destructive); }
  select, button { font: inherit; color: var(--orca-foreground); background: var(--orca-input);
                   border: 1px solid var(--orca-border); border-radius: var(--orca-radius); padding: 2px 8px; }
  button { cursor: pointer; }
  button.on, button.primary { background: var(--orca-primary); color: var(--orca-primary-foreground);
                                border-color: var(--orca-primary); }
  button[aria-disabled="true"] { cursor: not-allowed; opacity: 0.5; }
  .disclosure { position: relative; display: inline-flex; }
  .menu { position: absolute; z-index: 15; top: calc(100% + 6px); right: 0; display: flex; flex-direction: column;
          gap: 8px; min-width: 220px; padding: 10px; border: 1px solid var(--orca-border);
          border-radius: var(--orca-radius); background: var(--orca-card); box-shadow: 0 8px 24px rgb(0 0 0 / 28%); }
  .menu[hidden] { display: none; }
  .field { display: grid; gap: 4px; color: var(--orca-muted-foreground); }
  .field[hidden] { display: none; }
  .field select { width: 100%; color: var(--orca-foreground); }
  .settings-menu { left: 0; right: auto; } /* the encoding button sits at the start of the bar */
  .settings-menu > button { align-self: flex-start; }
  .save-menu { min-width: 210px; gap: 4px; }
  .save-menu .tip-wrap, .save-menu button { width: 100%; }
  .save-menu button { padding: 6px 8px; text-align: left; }
  .tip-wrap { position: relative; display: inline-flex; }
  .tip { position: absolute; z-index: 20; top: calc(100% + 8px); right: 0; width: max-content;
         max-width: min(320px, calc(100vw - 24px)); padding: 8px 10px; border: 1px solid var(--orca-border);
         border-radius: var(--orca-radius); color: var(--orca-foreground); background: var(--orca-card);
         box-shadow: 0 6px 20px rgb(0 0 0 / 28%); line-height: 1.45; white-space: normal;
         opacity: 0; visibility: hidden; transform: translateY(-4px); transition: 120ms ease;
         pointer-events: none; }
  .tip::before { content: ''; position: absolute; right: 14px; bottom: 100%; border: 5px solid transparent;
                 border-bottom-color: var(--orca-border); }
  .tip-wrap:hover .tip, .tip-wrap:focus-within .tip { opacity: 1; visibility: visible; transform: translateY(0); }
  .tip[hidden] { display: none; }
  .menu-note { color: var(--orca-muted-foreground); line-height: 1.45; }
  .menu-note[hidden] { display: none; }
  .check { display: flex; gap: 6px; align-items: center; color: var(--orca-foreground); }
  .banner { flex: none; display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; padding: 8px 10px;
            border-bottom: 1px solid var(--orca-border);
            background: color-mix(in srgb, var(--orca-destructive) 12%, var(--orca-background)); }
  .banner[hidden] { display: none; }
  .banner .lead { font-weight: 600; margin-right: 4px; }
  .banner .candidate { display: inline-flex; gap: 8px; align-items: baseline; max-width: 100%; }
  .banner .candidate b { white-space: nowrap; }
  .banner .preview { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 28ch;
                     color: var(--orca-muted-foreground); font-family: var(--orca-font-mono); }
  .banner .x { margin-left: auto; border: 0; background: none; color: var(--orca-muted-foreground); }
  .scroll { flex: 1; overflow: auto; }
  .hint { margin: 16px; padding: 24px; border: 1px dashed var(--orca-border); border-radius: var(--orca-radius);
          color: var(--orca-muted-foreground); text-align: center; }
  body.dragging .scroll { outline: 2px dashed var(--orca-ring); outline-offset: -6px; }
  table { border-collapse: separate; border-spacing: 0; font-family: var(--orca-font-mono); }
  th, td { border-right: 1px solid var(--orca-border); border-bottom: 1px solid var(--orca-border);
           padding: 3px 8px; vertical-align: top; }
  td { max-width: 40ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  td[contenteditable] { white-space: pre-wrap; overflow-wrap: anywhere; text-overflow: clip; }
  thead th { position: sticky; top: 0; z-index: 2; background: var(--orca-muted); text-align: left; }
  tbody tr { background: var(--orca-background); }
  tbody tr:nth-child(even) { background: color-mix(in srgb, var(--orca-muted) 45%, var(--orca-background)); }
  tbody tr:hover { background: color-mix(in srgb, var(--orca-accent) 55%, var(--orca-background)); }
  td.n { position: sticky; left: 0; z-index: 1; background: inherit; color: var(--orca-muted-foreground);
         text-align: right; font-variant-numeric: tabular-nums; }
  thead th:first-child { left: 0; z-index: 3; }
  /* Tints are background images so a frozen cell keeps its opaque row color underneath. */
  [contenteditable="plaintext-only"] { outline: none;
    background-image: linear-gradient(color-mix(in srgb, var(--orca-accent) 25%, transparent), color-mix(in srgb, var(--orca-accent) 25%, transparent)); }
  .changed { background-image: linear-gradient(color-mix(in srgb, var(--orca-primary) 20%, transparent), color-mix(in srgb, var(--orca-primary) 20%, transparent));
             box-shadow: inset 3px 0 0 var(--orca-primary); }
  [contenteditable="plaintext-only"]:focus { box-shadow: inset 0 0 0 2px var(--orca-ring); }
  .flash { outline: 2px solid var(--orca-ring); outline-offset: -2px; }
  ::highlight(search) { background-color: Mark; color: MarkText; }
  .jump { margin-left: 8px; font-size: 12px; padding: 0 6px; }
  .jump[hidden] { display: none; }
  .search { flex: 1 1 14ch; max-width: 28ch; min-width: 8ch; font: inherit; color: var(--orca-foreground); background: var(--orca-input);
            border: 1px solid var(--orca-border); border-radius: var(--orca-radius); padding: 2px 8px; }
  .search[hidden] { display: none; }
  thead th { white-space: nowrap; }
  .sort { border: 0; background: none; padding: 0 0 0 4px; color: var(--orca-muted-foreground); }
  .sort.on { color: var(--orca-primary); }
  .pin { border: 0; background: none; padding: 0 0 0 4px; filter: grayscale(1); }
  .pin.on { filter: none; }
  .sort:not(.on), .pin:not(.on) { opacity: 0; }
  th:hover .sort, th:hover .pin, .sort:focus-visible, .pin:focus-visible { opacity: 1; }
  .grip { position: absolute; top: 0; right: 0; width: 6px; height: 100%; cursor: col-resize; z-index: 1; touch-action: none; }
  .detail { position: fixed; inset: 8% 6%; z-index: 30; display: flex; flex-direction: column; gap: 8px; padding: 12px;
            border: 1px solid var(--orca-border); border-radius: var(--orca-radius); background: var(--orca-card);
            box-shadow: 0 12px 32px rgb(0 0 0 / 35%); }
  .detail[hidden] { display: none; }
  .detail pre { flex: 1; margin: 0; overflow: auto; white-space: pre-wrap; word-break: break-word; font: 13px var(--orca-font-mono); }
  .detail .actions { display: flex; gap: 8px; justify-content: flex-end; }
  textarea { box-sizing: border-box; width: 100%; height: 100%; margin: 0; padding: 10px; border: 0; resize: none;
             font: 13px var(--orca-font-mono); color: var(--orca-foreground); background: var(--orca-background); }`
