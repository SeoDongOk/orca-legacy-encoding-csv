import { setControlOff } from './control-ui'

// Small DOM helpers the viewer and its banner share.
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string) => {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  return node
}

let tooltipId = 0
const tooltips = new WeakMap<HTMLButtonElement, HTMLSpanElement>()

/** Wraps a focusable control so its explanation can use Orca's theme instead of a native title. */
export function withTooltip(button: HTMLButtonElement): HTMLSpanElement {
  const wrap = el('span', 'tip-wrap')
  const tooltip = el('span', 'tip')
  tooltip.id = `control-tip-${++tooltipId}`
  tooltip.setAttribute('role', 'tooltip')
  tooltip.hidden = true
  tooltips.set(button, tooltip)
  wrap.append(button, tooltip)
  return wrap
}

export function setOff(button: HTMLButtonElement, off: boolean, explanation: string): void {
  const tooltip = tooltips.get(button)
  if (!tooltip) throw new Error('Button needs withTooltip before setOff')
  setControlOff({ button, tooltip }, off, explanation)
}
export const isOff = (button: HTMLButtonElement) => button.getAttribute('aria-disabled') === 'true'

/** Orca's frames have no clipboard permission, but a copy made inside the click still works, so
 *  copy synchronously (never after an await, which can end the click's activation). */
export function writeClipboard(text: string): boolean {
  const area = el('textarea')
  area.value = text
  area.style.cssText = 'position:fixed;opacity:0'
  document.body.append(area)
  area.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  area.remove()
  return ok
}
