'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { read } = require('./helpers')

test('focus rings stay inside clipping boxes and reach 3:1 on light surfaces', () => {
  const theme = read('source/css/toybox-theme.css')
  // A ring drawn 4px outside the control would be cut off by these scrolling and clipping boxes.
  const inner = theme.split('\n').find(line => line.endsWith(':focus-visible { outline-offset: -3px; }'))
  assert.ok(inner)
  for (const box of ['.toybox-collection-nav', '.toybox-collection-rail', '#card-toc .toc-content', '#local-search .search-result-list', '.highlight-tools']) {
    assert.ok(inner.includes(`body.toybox-theme ${box} :focus-visible`), box)
  }
  // The bright accent is under 3:1 on light surfaces; the ink is its deeper shade there and the accent itself in dark mode.
  const rings = theme.split('\n').filter(line => line.includes(':focus'))
    .flatMap(line => [...line.matchAll(/outline: \dpx solid var\((--[\w-]+)\)/g)].map(match => match[1]))
  assert.ok(rings.length >= 4)
  assert.deepEqual([...new Set(rings)], ['--accent-secondary-ink'])
  assert.match(read('source/css/sprite-lab.css'), /:focus-visible \{\n[^}]*box-shadow: inset 0 0 0 3px var\(--accent-secondary-ink\);/)
  const tokens = read('source/css/cartridge-tokens.css')
  assert.match(tokens, /--accent-secondary-depth: #08768f;\n\s+--accent-secondary-ink: var\(--accent-secondary-depth\);/)
  assert.match(tokens, /\[data-theme='dark'\] body\.toybox-theme \{[^}]*--accent-secondary-ink: var\(--accent-secondary\);/)
})
