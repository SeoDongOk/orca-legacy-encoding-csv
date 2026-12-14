import type { Candidate, Encoding } from './decode'
import { el } from './dom'
import { localized, t } from './strings'

/** The "looks garbled?" bar: one button per encoding that reads the file cleanly, each previewing
 *  the file's first non-ASCII line, then "choose…" and a dismiss button. */
export function garbledBanner(
  candidates: Candidate[],
  short: Record<Encoding, string>,
  on: { pick(encoding: Encoding): void; choose(): void; dismiss(): void }
): HTMLElement[] {
  const lead = el('span', 'lead')
  lead.textContent = t.garbled
  const choices = candidates.map((c) => {
    const button = el('button', 'candidate')
    const label = el('b')
    label.textContent = short[c.encoding]
    const preview = el('span', 'preview')
    preview.textContent = c.preview // file data: text only
    button.title = localized.encodings[c.encoding]
    button.append(label, preview)
    button.addEventListener('click', () => on.pick(c.encoding))
    return button
  })
  const none = el('span', 'preview')
  none.textContent = t.noCandidate
  const choose = el('button')
  choose.textContent = t.pickEncoding
  choose.addEventListener('click', (event) => {
    event.stopPropagation() // the document click handler would close the menu it opens
    on.choose()
  })
  const x = el('button', 'x')
  x.textContent = '×'
  x.setAttribute('aria-label', t.dismiss)
  x.addEventListener('click', () => on.dismiss())
  return [lead, ...(choices.length ? choices : [none]), choose, x]
}
