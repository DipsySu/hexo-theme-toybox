'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { read } = require('./helpers')

// WCAG 2 contrast ratio of two #rrggbb colours.
function contrast (a, b) {
  const luminance = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

// The hex custom properties declared in the first `selector { ... }` block of a stylesheet.
function palette (file, selector) {
  const css = read(file)
  const start = css.indexOf(selector + ' {')
  assert.ok(start >= 0, `${file} has no ${selector} block`)
  const block = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries([...block.matchAll(/(--[\w-]+): (#[0-9a-f]{6})\b/gi)].map(match => [match[1], match[2]]))
}

test('muted ink reaches 4.5:1 on every surface of both skins in both colour modes', () => {
  assert.equal(contrast('#ffffff', '#000000').toFixed(1), '21.0')
  const palettes = [
    ['source/css/cartridge-tokens.css', 'body.toybox-theme'],
    ['source/css/cartridge-tokens.css', "[data-theme='dark'] body.toybox-theme"],
    ['source/css/paper-stage.css', 'body.toybox-paper'],
    ['source/css/paper-stage.css', "[data-theme='dark'] body.toybox-paper"]
  ]
  for (const [file, selector] of palettes) {
    const colours = palette(file, selector)
    for (const surface of ['--color-desk', '--color-surface', '--color-surface-soft', '--color-surface-muted']) {
      const ratio = contrast(colours['--color-muted'], colours[surface])
      assert.ok(ratio >= 4.5, `${selector} ${surface}: ${ratio.toFixed(2)}`)
    }
  }
})
