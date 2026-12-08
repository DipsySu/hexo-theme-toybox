'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { read } = require('./helpers')

test('hover looks wait for a pointer that can hover and taps get a pressed look instead', () => {
  // A tap leaves :hover stuck on touch screens, so every hover rule of the theme layer is gated.
  for (const file of ['source/css/toybox-theme.css', 'source/css/toybox-settings.css']) {
    read(file).split('\n').filter(line => line.includes(':hover')).forEach(line => {
      assert.match(line, /^@media \(hover: hover\) \{ [^{}]+:hover[^{}]* \{[^{}]+\} \}$/, `${file}: ${line.slice(0, 90)}`)
    })
  }
  const theme = read('source/css/toybox-theme.css')
  assert.match(theme, /^body button:not\(\[class\^='f-'\]\):active \{ [^}]*background: var\(--color-surface-soft\); box-shadow: var\(--shadow-pressed\); \}$/m)
  assert.match(theme, /^\.toybox-collection-view \.toybox-tag-label:active \{/m)
  assert.match(theme, /^body\.toybox-theme #rightside > div > button:active \{/m)
  assert.match(read('source/css/toybox-settings.css'), /^body\.toybox-theme \.toybox-segmented button:active \{/m)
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
