type AttributeTarget = {
  setAttribute(name: string, value: string): void
  removeAttribute(name: string): void
}

type TooltipTarget = {
  id: string
  textContent: string | null
  hidden: boolean
}

export type TooltipParts = {
  button: AttributeTarget
  tooltip: TooltipTarget
}

type DisclosureButton = {
  setAttribute(name: string, value: string): void
}

type DisclosurePanel = {
  hidden: boolean
}

export function setDisclosure(button: DisclosureButton, panel: DisclosurePanel, open: boolean): void {
  button.setAttribute('aria-expanded', String(open))
  panel.hidden = !open
}

/** Keeps an aria-disabled control focusable while explaining its state with a styled tooltip. */
export function setControlOff({ button, tooltip }: TooltipParts, off: boolean, explanation: string): void {
  button.setAttribute('aria-disabled', String(off))
  button.removeAttribute('title')
  tooltip.textContent = explanation
  tooltip.hidden = explanation.length === 0
  if (explanation) button.setAttribute('aria-describedby', tooltip.id)
  else button.removeAttribute('aria-describedby')
}
