'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { read, section, walk } = require('./helpers')

test('theme styles name the properties they transition instead of `all`', () => {
  // These three are rewritten by the navigation (#5), rightside (#13) and drawer
  // (#29) fixes; the allowance can drop to zero once those land.
  const pending = { 'source/css/_layout/head.styl': 1, 'source/css/_layout/rightside.styl': 1, 'source/css/_layout/sidebar.styl': 1 }
  walk('source/css', /\.(?:css|styl)$/).forEach(file => {
    const count = (read(file).match(/transition:\s*all\b/g) || []).length
    assert.ok(count <= (pending[file] || 0), `${file} transitions all`)
  })
})

test('links fade colours only and press-style links never tween their sink', () => {
  const link = section('source/css/_global/index.styl', '\na\n', '\n\n')
  assert.match(link, /transition: color var\(--motion-fast\)/)
  assert.doesNotMatch(link, /transform|box-shadow|\ball\b/)

  const press = section('source/css/_global/index.styl', 'body.toybox-theme #nav-utilities .site-page,', '\n\n')
  for (const selector of ['.toybox-open-button', '.toybox-card-arrow', '.toybox-page-step']) assert.ok(press.includes(selector), selector)
  assert.match(press, /box-shadow var\(--motion-fast\)/)
  assert.doesNotMatch(press, /transform|\ball\b/)
})

test('a theme switch suspends every transition while the colours swap', () => {
  const tokens = read('source/css/cartridge-tokens.css')
  assert.match(tokens, /html\.toybox-mode-switching \*, html\.toybox-mode-switching \*::before, html\.toybox-mode-switching \*::after \{ transition: none !important; \}/)
})
