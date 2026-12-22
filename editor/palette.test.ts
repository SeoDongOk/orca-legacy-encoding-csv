import { assert, test } from 'orca/testing'
import { CELL_MIX, PALETTE } from './palette'

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const luminance = (c: number[]) => {
  const [r, g, b] = c.map((v) => {
    const x = v / 255
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
// color-mix(in srgb, hue CELL_MIX%, foreground)
const mixed = (hue: string, fg: string) => rgb(hue).map((v, i) => (v * CELL_MIX + rgb(fg)[i] * (100 - CELL_MIX)) / 100)

test('every column color reads at WCAG AA (4.5:1) on light and dark backgrounds', () => {
  const themes = [
    ['#0a0a0a', '#ffffff'], // light: text, background (measured in Orca 1.4.311)
    ['#fafafa', '#0a0a0a'], // dark
    ['#fafafa', '#262626'] // dark, striped row
  ]
  for (const hue of PALETTE) {
    for (const [fg, bg] of themes) {
      const ratio = contrast(mixed(hue, fg), rgb(bg))
      assert.ok(ratio >= 4.5, `${hue} on ${bg}: ${ratio.toFixed(2)}`)
    }
  }
})
