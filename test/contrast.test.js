'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { parse } = require('@adobe/css-tools')
const stylus = require('stylus')
const yaml = require('js-yaml')
const { file, read } = require('./helpers')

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

const THEME = 'source/css/toybox-theme.css'
const PAPER = 'source/css/paper-stage.css'
const TOKENS = 'source/css/cartridge-tokens.css'

// The custom properties of the first `selector { ... }` block of a stylesheet (after `within`, an at-rule), unresolved.
function declared (file, selector, within = '') {
  const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '')
  const from = within ? css.indexOf(within) : 0
  assert.ok(from >= 0, `${file} has no ${within}`)
  const start = css.indexOf(selector + ' {', from)
  assert.ok(start >= 0, `${file} has no ${selector} block`)
  const block = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(match => [match[1], match[2].trim()]))
}

// A colour as the body computes it in a skin and colour mode. The paper skin's body carries both classes: its
// light block beats the cartridge one (paper-stage.css loads later), the cartridge dark block beats both by
// specificity, and the paper dark block beats that. Print adds each file's own dark reset after its dark block.
function resolver (skin, mode, media = 'screen') {
  const layers = [declared(TOKENS, 'body.toybox-theme')]
  if (skin === 'paper') layers.push(declared(PAPER, 'body.toybox-paper'))
  if (mode === 'dark') {
    layers.push(declared(TOKENS, "[data-theme='dark'] body.toybox-theme"))
    if (media === 'print') layers.push(declared(THEME, "[data-theme='dark'] body.toybox-theme", '@media print'))
    if (skin === 'paper') layers.push(declared(PAPER, "[data-theme='dark'] body.toybox-paper"))
    if (skin === 'paper' && media === 'print') layers.push(declared(PAPER, "[data-theme='dark'] body.toybox-paper", '@media print'))
  }
  const tokens = Object.assign({}, ...layers)
  // Every token is declared on body, so a var() in one resolves against the same palette.
  const resolve = value => {
    const reference = /^var\((--[\w-]+)\)$/.exec(value)
    if (!reference) return value
    assert.ok(tokens[reference[1]], `${skin} ${mode} ${media}: ${reference[1]} is not declared`)
    return resolve(tokens[reference[1]])
  }
  return resolve
}

// The declarations of the rule that starts a line with `selector {`.
function rule (file, selector) {
  const css = read(file)
  const start = css.search(new RegExp('(?:^|\\n)' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{'))
  assert.ok(start >= 0, `${file} has no ${selector} rule`)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  return Object.fromEntries(body.split(';').map(part => part.trim()).filter(Boolean).map(part => [part.slice(0, part.indexOf(':')).trim(), part.slice(part.indexOf(':') + 1).trim()]))
}

// Text drawn in an accent, or on an accent fill: the rule that sets its colour and the rule that paints the surface
// under it, with the paper skin's own rules where it has them.
const ACCENT_TEXT = [
  { what: 'search keyword', text: [THEME, 'body.toybox-theme #local-search .search-keyword'], fill: [THEME, 'body.toybox-theme #local-search .search-dialog'] },
  { what: 'search error', text: [THEME, '#search-error'], fill: [THEME, 'body.toybox-theme #local-search .search-dialog'] },
  { what: 'current nav item', text: [THEME, 'body.toybox-theme #nav .menus_item > .site-page.pixel-active'], fill: [THEME, 'body.toybox-theme #page-header #nav'], paper: { text: [PAPER, 'body.toybox-paper #nav .menus_item > .site-page.pixel-active'], fill: [PAPER, 'body.toybox-paper #nav .menus_item > .site-page.pixel-active'] } },
  { what: 'current collection tab', text: [THEME, '.toybox-collection-view .toybox-collection-nav-link.is-active'], fill: [THEME, 'body.toybox-theme #page-header'], paper: { fill: [PAPER, '.toybox-paper .toybox-collection-nav-link.is-active'] } },
  { what: 'current rail entry', text: [THEME, '.toybox-collection-view .toybox-rail-link.is-current'], fill: [THEME, '.toybox-collection-view .toybox-rail-link.is-current'] },
  { what: 'current contents entry', text: [THEME, 'body.toybox-post #card-toc .toc-link.active'], fill: [THEME, 'body.toybox-post #card-toc .toc-link.active'], paper: { fill: [PAPER, 'body.toybox-paper.toybox-post #card-toc .toc-link.active'] } },
  { what: 'ledger year', text: [THEME, '.toybox-collection-view .toybox-ledger-year'], fill: [THEME, 'body.toybox-theme'], paper: { text: [PAPER, '.toybox-paper .toybox-ledger-year'], fill: [PAPER, 'body.toybox-paper'] } }
]

test('accent text and current items reach 4.5:1 in both skins and colour modes, and in print', () => {
  for (const skin of ['cartridge', 'paper']) {
    for (const mode of ['light', 'dark']) {
      const resolve = resolver(skin, mode)
      for (const item of ACCENT_TEXT) {
        const own = skin === 'paper' && item.paper ? item.paper : {}
        const text = rule(...(own.text || item.text)).color
        const fill = rule(...(own.fill || item.fill)).background
        assert.ok(text && fill, `${skin} ${item.what}`)
        const ratio = contrast(resolve(text), resolve(fill))
        assert.ok(ratio >= 4.5, `${skin} ${mode} ${item.what}: ${text} on ${fill} is ${ratio.toFixed(2)}:1`)
      }
    }
    // Dark mode prints in the light palette, the ink included: the dark ink is for dark surfaces only.
    const print = resolver(skin, 'dark', 'print')
    assert.equal(print('var(--accent-primary-ink)'), resolver(skin, 'light')('var(--accent-primary-ink)'), `${skin}: dark mode prints the light ink`)
    for (const surface of ['--color-desk', '--color-surface', '--color-surface-soft']) {
      const ratio = contrast(print('var(--accent-primary-ink)'), print(`var(${surface})`))
      assert.ok(ratio >= 4.5, `${skin} dark print ${surface}: ${ratio.toFixed(2)}:1`)
    }
  }
})

test('the open button on the selected cartridge reaches 4.5:1 in both skins', () => {
  const hex = colour => ({ white: '#ffffff', '#fff': '#ffffff' })[colour] || colour
  for (const [file, selector] of [
    ['source/css/home-toybox.css', 'body.toybox-home .toybox-featured .toybox-open-button'],
    [PAPER, 'body.toybox-paper.toybox-home .toybox-featured .toybox-open-button']
  ]) {
    const { color, background } = rule(file, selector)
    const ratio = contrast(hex(color), hex(background))
    assert.ok(ratio >= 4.5, `${selector}: ${color} on ${background} is ${ratio.toFixed(2)}:1`)
  }
})

test('light hover text contrasts with the surface beneath it in each skin', () => {
  const config = yaml.load(read('_config.yml'))
  config.beautify.enable = true
  config.local_search.enable = true
  const base = stylus(read('source/css/index.styl'))
    .set('filename', file('source/css/index.styl'))
    .define('hexo-config', key => key.val.split('.').reduce((value, part) => value?.[part], config))
    .define('$highlight_enable', true).define('$highlight_line_number', true)
    .define('$prismjs_enable', false).define('$prismjs_line_number', false)
    .render()
  const hoverRules = [base, read(THEME), read('source/css/home-toybox.css')].flatMap(css =>
    parse(css).stylesheet.rules.filter(node => node.type === 'media' && node.media === '(hover: hover)').flatMap(node => node.rules))

  const cases = [
    ['body.toybox-theme a:hover', '--color-desk'],
    ['body.toybox-theme #nav .menus_item > .site-page:hover', '--color-surface'],
    ['.toybox-collection-view .toybox-breadcrumb a:hover', '--color-surface'],
    ['.toybox-collection-view .toybox-ledger-row:hover .toybox-ledger-title', '--color-surface-soft'],
    ['.toybox-collection-view a.toybox-category-child:hover', '--color-surface-soft'],
    ['body.toybox-theme #body-wrap #post-info .toybox-post-back:hover', '--color-surface'],
    ['#local-search .search-dialog .local-search-hit-item a:hover', '--color-surface'],
    ['.site-data > a:hover div', '--color-surface'],
    ['.toybox-resume-link:hover .toybox-resume-title', '--color-desk'],
    ['body.toybox-home .toybox-resume-clear:hover', '--color-surface-soft'],
    ['#article-container .highlight-tools .copy-button:hover', '--color-surface-soft'],
    ["html:not([data-theme='dark']) body.toybox-page #article-container a:hover", '--color-surface'],
    ["html:not([data-theme='dark']) #article-container.post-content ol > li:hover::marker", '--color-surface']
  ]
  for (const skin of ['cartridge', 'paper']) {
    const resolve = resolver(skin, 'light')
    for (const [selector, surface] of cases) {
      const matched = hoverRules.find(rule => rule.selectors?.includes(selector))
      const foreground = matched?.declarations.find(property => property.property === 'color')?.value.replace(/\s*!important$/, '')
      assert.ok(foreground, `missing hover text colour for ${selector}`)
      const ratio = contrast(resolve(foreground), resolve(`var(${surface})`))
      assert.ok(ratio > 4.5, `${skin} ${selector} on ${surface}: ${ratio.toFixed(2)}:1`)
    }
    const dark = resolver(skin, 'dark')
    assert.equal(dark('var(--accent-hover-ink)'), dark('var(--accent-primary)'), `${skin} dark hover`)
  }
})
