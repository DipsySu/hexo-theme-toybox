'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { read } = require('./helpers')

test('focus rings stay inside clipping boxes and reach 3:1 on light surfaces', () => {
  const theme = read('source/css/toybox-theme.css')
  // A ring drawn 4px outside the control would be cut off by these scrolling and clipping boxes, or by the boxes
  // whose links fill them edge to edge (the brand, category boxes, media frames, the post pager).
  const inner = theme.split('\n').find(line => line.endsWith(':focus-visible { outline-offset: -3px; }'))
  assert.ok(inner)
  for (const box of ['.toybox-collection-nav', '.toybox-collection-rail', '#card-toc .toc-content', '#local-search .search-result-list', '.highlight-tools', '#blog-info', '.toybox-category-box', '.pixel-media-frame', '#pagination.pagination-post', '#article-container figure.highlight']) {
    assert.ok(inner.includes(`body.toybox-theme ${box} :focus-visible`), box)
  }
  // The code block's figure scrolls (overflow: auto) and clips its toolbar, its expand button and the code table,
  // which is a keyboard stop of its own when its lines overflow. A descendant selector covers all of them, and the
  // ID keeps it above the plain ring whatever the order.
  assert.match(read('source/css/_highlight/highlight.styl'), /\$code-block\n\s+overflow: auto\n/)
  assert.ok(inner.includes('body.toybox-theme #article-container figure.highlight :focus-visible'))
  assert.doesNotMatch(inner, /figure\.highlight >/, 'the expand button and the toolbar sit in the figure too')
  // An image link is an inline box around a block image, so the image carries the ring.
  assert.match(theme, /^body\.toybox-theme \.pixel-media-frame a:has\(> img\):focus-visible \{ outline: none; \}$/m)
  assert.match(theme, /^body\.toybox-theme \.pixel-media-frame a:focus-visible > img \{ outline: 3px solid var\(--accent-secondary-ink\); outline-offset: -3px; \}$/m)
  // Related rows no longer clip (their covers stopped zooming), so their links keep the outer ring.
  assert.match(theme, /^body\.toybox-post \.relatedPosts-list > div \{ (?![^}]*overflow)[^}]*\}$/m)
  assert.doesNotMatch(inner, /relatedPosts/)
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
