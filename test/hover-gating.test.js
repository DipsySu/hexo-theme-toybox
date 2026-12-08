'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { read, walk } = require('./helpers')

// Selectors of the :hover rules that no @media (hover: hover) block encloses. A list that also names the same
// selector without :hover only pins a state's look under the pointer (`.x.is-active, .x.is-active:hover`).
function ungatedHovers (css) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const open = []
  const found = []
  let text = ''
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (char === '"' || char === "'") {
      const end = source.indexOf(char, i + 1)
      text += source.slice(i, end + 1)
      i = end
    } else if (char === '{') {
      open.push(text.trim())
      text = ''
    } else if (char === '}') {
      const prelude = open.pop()
      const selectors = prelude.split(',').map(selector => selector.trim())
      const hovers = selectors.filter(selector => selector.includes(':hover'))
      const pinned = hovers.every(selector => selectors.includes(selector.replace(/:hover/g, '')))
      const gated = open.some(outer => /^@media\b[^{]*\(hover: hover\)/.test(outer))
      if (!prelude.startsWith('@') && hovers.length && !pinned && !gated) found.push(prelude)
      text = ''
    } else if (char === ';' && !open.length) {
      text = ''
    } else {
      text += char
    }
  }
  return found
}

test('hover looks wait for a pointer that can hover and taps get a pressed look instead', () => {
  // A tap leaves :hover stuck on touch screens, so every hover look of the hand-written CSS is gated.
  assert.deepEqual(ungatedHovers('a:hover { color: red } @media (hover: hover) { b:hover { color: red } } .c.on, .c.on:hover { color: red }'), ['a:hover'])
  for (const file of walk('source/css', /\.css$/).filter(name => !name.includes('_third-party'))) {
    assert.deepEqual(ungatedHovers(read(file)), [], file)
  }
  assert.match(read('source/css/_layout/rightside.styl'), /@media \(hover: hover\)\n\s+&:hover\n\s+\.scroll-percent\n/)
  const theme = read('source/css/toybox-theme.css')
  assert.match(theme, /^body button:not\(\[class\^='f-'\]\):active \{ [^}]*background: var\(--color-surface-soft\); box-shadow: var\(--shadow-pressed\); \}$/m)
  assert.match(theme, /^\.toybox-collection-view \.toybox-tag-label:active \{/m)
  assert.match(theme, /^body\.toybox-theme #rightside > div > button:active \{/m)
  assert.match(read('source/css/toybox-settings.css'), /^body\.toybox-theme \.toybox-segmented button:active \{/m)
  // Pager and related covers stay still, so their titles take the accent ink under the pointer and on a tap.
  for (const state of ['hover', 'active']) {
    const titles = [`#pagination.pagination-post a:${state} .prev_info`, `#pagination.pagination-post a:${state} .next_info`, `#post .relatedPosts-list a:${state} .title`]
    const rule = theme.split('\n').find(line => titles.every(title => line.includes(title)))
    assert.ok(rule, state)
    assert.match(rule, /\{ color: var\(--accent-primary-ink\); \}/)
  }
  // iOS Safari only applies :active while a touchstart listener exists.
  assert.match(read('source/js/main.js'), /^document\.addEventListener\('touchstart', \(\) => \{\}, \{ passive: true \}\)$/m)
})

test('the mobile menu, friend links and related posts drop the Butterfly hover animations and blue', () => {
  assert.match(read('source/css/toybox-theme.css'), /body\.toybox-theme #toggle-menu \.site-page::after \{ content: none; \}/)
  const flink = read('source/css/_page/flink.styl')
  assert.doesNotMatch(flink, /text-bg-hover|transition: width|margin-left: -10px|width: 0\b/)
  assert.match(flink, /@media \(hover: hover\)\n\s+&:hover\n\s+border-color: var\(--color-border-strong\)\n\s+background: var\(--color-surface-soft\)/)
  // The card clips its overflow, so the link fills it and rings it from the inside.
  assert.match(flink, /\n\s+a\n\s+display: block\n\s+height: 100%\n[\s\S]*?&:focus-visible\n\s+outline-offset: -3px\n/)
  assert.doesNotMatch(read('source/css/_layout/relatedposts.styl'), /postImgHover/)
  assert.doesNotMatch(read('source/css/_layout/aside.styl'), /rotate\(360deg\)/)
  // No Stylus hover block paints Butterfly's blue any more.
  for (const file of ['_layout/head.styl', '_layout/sidebar.styl', '_layout/aside.styl', '_layout/post.styl', '_highlight/highlight.styl', '_search/local-search.styl']) {
    const lines = read('source/css/' + file).split('\n')
    lines.forEach((line, index) => {
      if (!/&:hover/.test(line)) return
      const indent = line.search(/\S/)
      for (let next = index + 1; next < lines.length && (!lines[next].trim() || lines[next].search(/\S/) > indent); next++) {
        assert.doesNotMatch(lines[next], /\$light-blue|\$theme-color|\$search-color|--text-bg-hover/, `${file}:${next + 1}`)
      }
    })
  }
})
