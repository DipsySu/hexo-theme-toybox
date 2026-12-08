'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const stylus = require('stylus')
const { evaluate, read, section } = require('./helpers')

const forced = read('source/css/toybox-forced-colors.css')
const ANIM = 'source/js/pixel-anim-toggle.js'

// The selector list in front of the first rule whose declarations start with `declarations`.
const selectorsOf = declarations => forced.match(new RegExp('([^{}]+)\\{ ' + declarations.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))[1]

test('Stylus pixel icons take a system text colour in forced colours', () => {
  const mixin = section('source/css/_global/function.styl', 'pixelIcon(icon', '// card hover')
  const css = stylus(`${mixin}\n.link\n  &:after\n    pixelIcon(url('a.svg'), LinkText)\n.note\n  &:before\n    pixelIcon(url('b.svg'))\n`).render()
  assert.match(css, /@media \(forced-colors: active\) \{\s*\.link:after \{\s*forced-color-adjust: none;\s*background-color: LinkText;/)
  assert.match(css, /@media \(forced-colors: active\) \{\s*\.note:before \{\s*forced-color-adjust: none;\s*background-color: CanvasText;/)
  assert.match(read('source/css/_layout/post.styl'), /a\.headerlink\n\s+&:after\n\s+pixelIcon\(\$pixel-icon-link, LinkText\)/)
})

test('forced colours keep current and pressed states visible without relying on colour', () => {
  // Transparent bars would turn visible, so resting items paint them Canvas.
  const resting = selectorsOf('border-color: Canvas !important; }')
  for (const selector of ['#nav .menus_item > .site-page', '.toybox-collection-nav-link', '#card-toc .toc-link', '.toybox-deck-controls [data-toybox-direction]']) assert.ok(resting.includes(selector), selector)
  assert.match(forced, /\(min-width: 901px\) \{\n\s+\.toybox-collection-view \.toybox-rail-link:not\(\.is-current\) \{ border-left-color: Canvas !important; \}/)

  const current = selectorsOf('border-color: Highlight !important; text-decoration: underline 2px;')
  for (const selector of ['#nav .menus_item > .site-page.pixel-active', '#sidebar-menus .site-page.pixel-active', '.toybox-collection-nav-link.is-active', '.toybox-rail-link.is-current', '#card-toc .toc-link.active']) assert.ok(current.includes(selector), selector)

  // Pressed fills opt out of forcing: a forced label would sit on a Canvas backplate inside the Highlight fill.
  const pressed = selectorsOf('forced-color-adjust: none; border-color: Highlight !important; background: Highlight !important; box-shadow: none !important; color: HighlightText !important;')
  for (const selector of ["#toybox-preferences-btn.is-active", ".toybox-segmented button[aria-pressed='true']", ".toybox-action-grid button[aria-pressed='true']", '.pixel-sprite-test-cell.is-active']) assert.ok(pressed.includes(selector), selector)
  const pressedIcons = selectorsOf('background-color: HighlightText !important; }')
  for (const selector of [".toybox-action-grid button[aria-pressed='true'] [class*='fa-']::before", "#toybox-preferences-btn.is-active [class*='fa-']::before"]) assert.ok(pressedIcons.includes(selector), selector)

  // Lights and meters are backgrounds: they opt out of forcing and draw with system colours.
  assert.match(forced, /\.toybox-slot-light \{ forced-color-adjust: none; border: 1px solid ButtonText !important; background: ButtonFace !important;/)
  assert.match(forced, /\.toybox-slot\[aria-pressed='true'\] \.toybox-slot-light \{ border-color: Highlight !important; background: Highlight !important; color: HighlightText !important; \}/)
  assert.match(forced, /\.pixel-reading-meter-track,\n\s+body\.toybox-theme \.toybox-resume-track \{ forced-color-adjust: none; background: Canvas !important; outline: 1px solid CanvasText; \}/)
  assert.match(forced, /\.pixel-reading-meter-fill,\n\s+body\.toybox-theme \.toybox-resume-fill \{ forced-color-adjust: none; background: Highlight !important; \}/)
})

test('the navigation tells assistive technology which item is current', () => {
  const links = ['/', '/archives/', '/about/', 'https://elsewhere.example/archives/'].map(href => {
    const attributes = {}
    const classes = new Set()
    return {
      attributes,
      classes,
      getAttribute: name => name === 'href' ? href : attributes[name],
      setAttribute: (name, value) => { attributes[name] = value },
      removeAttribute: name => { delete attributes[name] },
      classList: { add: name => classes.add(name), remove: name => classes.delete(name) }
    }
  })
  const bodyClasses = new Set()
  const context = {
    URL,
    location: { origin: 'https://example.com', pathname: '/archives/' },
    window: { GLOBAL_CONFIG: { root: '/' } },
    document: { body: { classList: { contains: name => bodyClasses.has(name) } }, querySelectorAll: () => links }
  }
  const code = [
    section(ANIM, '  function rootPath(path) {', '  // toybox-settings.js loads first'),
    section(ANIM, '  function internalPathForLink(link)', '  function isClearedPath('),
    section(ANIM, '  // 把路径归一化', '  function enhancePixelUi()')
  ].join('\n')
  const markActiveNav = evaluate(code, context, 'markActiveNav')
  const states = () => links.map(link => link.attributes['aria-current'] || '')

  markActiveNav()
  assert.deepEqual(states(), ['', 'page', '', ''])
  assert.ok(links[1].classes.has('pixel-active'))
  context.location.pathname = '/archives/2026/12/'
  markActiveNav()
  assert.deepEqual(states(), ['', 'true', '', ''])
  // is_home() marks every home page, paginated ones included.
  context.location.pathname = '/page/2/'
  bodyClasses.add('toybox-home')
  markActiveNav()
  assert.deepEqual(states(), ['true', '', '', ''])
  assert.equal(links[1].classes.has('pixel-active'), false)
})
