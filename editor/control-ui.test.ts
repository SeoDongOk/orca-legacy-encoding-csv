import { assert, test } from 'orca/testing'
import { setControlOff, setDisclosure, type TooltipParts } from './control-ui'

function parts(): TooltipParts & { attrs: Map<string, string> } {
  const attrs = new Map<string, string>([['title', 'native tooltip']])
  return {
    attrs,
    button: {
      setAttribute: (name, value) => attrs.set(name, value),
      removeAttribute: (name) => attrs.delete(name)
    },
    tooltip: { id: 'save-reason', textContent: '', hidden: true }
  }
}

test('disabled controls expose a custom accessible tooltip instead of a native title', () => {
  const control = parts()
  setControlOff(control, true, 'CP949로 저장할 수 없는 문자: 😀')

  assert.equal(control.attrs.get('aria-disabled'), 'true')
  assert.equal(control.attrs.get('aria-describedby'), 'save-reason')
  assert.equal(control.attrs.has('title'), false)
  assert.equal(control.tooltip.hidden, false)
  assert.equal(control.tooltip.textContent, 'CP949로 저장할 수 없는 문자: 😀')
})

test('enabled controls hide an empty custom tooltip and clear its accessible description', () => {
  const control = parts()
  setControlOff(control, false, '')

  assert.equal(control.attrs.get('aria-disabled'), 'false')
  assert.equal(control.attrs.has('aria-describedby'), false)
  assert.equal(control.attrs.has('title'), false)
  assert.equal(control.tooltip.hidden, true)
  assert.equal(control.tooltip.textContent, '')
})

test('disclosure buttons keep panel visibility and aria-expanded in sync', () => {
  const attrs = new Map<string, string>()
  const button = { setAttribute: (name: string, value: string) => attrs.set(name, value) }
  const panel = { hidden: true }

  setDisclosure(button, panel, true)
  assert.equal(panel.hidden, false)
  assert.equal(attrs.get('aria-expanded'), 'true')

  setDisclosure(button, panel, false)
  assert.equal(panel.hidden, true)
  assert.equal(attrs.get('aria-expanded'), 'false')
})
