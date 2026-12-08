'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const vm = require('node:vm')
const pug = require('pug')
const { classList, compile, loadHexo, read, section, settingsRuntime, storage } = require('./helpers')

const head = read('layout/includes/head.pug')
const defaultBlock = head.match(/^-\n((?: {2}.+\n)+)/m)[1]
const bootstrapSource = head.match(/^script\.\n((?: {2}.*\n)+)/m)[1].replace(/^ {2}/gm, '')
const themeColorTag = head.match(/^meta\(name='theme-color'.*\n/m)[0]
// layout.pug's data-theme for <html>, set before it includes head.pug.
const initialTheme = read('layout/includes/layout.pug').match(/^- var toyboxInitialTheme = (.+)$/m)[1]
const THEME_COLOR = 'meta[name="theme-color"]'

// The head's Pug variables as rendered for a configured default and skin.
function rendered (configured, paper = false, locale = 'zh-CN') {
  const context = { theme: { toybox: { settings: { color_mode: { default: configured } } } }, toyboxPaper: paper, toybox_locale: () => locale }
  context.toyboxInitialTheme = vm.runInNewContext(initialTheme, context)
  vm.runInNewContext(defaultBlock, context)
  return context
}

// The theme-color meta exactly as the server renders it, before any script runs.
const renderThemeColor = pug.compile('-\n' + defaultBlock + themeColorTag)
function serverThemeColor (configured, paper = false) {
  return renderThemeColor(rendered(configured, paper)).match(/^<meta name="theme-color" content="([^"]*)"\/?>$/)[1]
}

// Each skin's --color-surface per resolved theme, read from its stylesheet.
function surfaces (file, selector) {
  const value = block => section(file, block + ' {', '}').match(/--color-surface:\s*([^;]+);/)[1].trim()
  return { light: value(selector), dark: value(`[data-theme='dark'] ${selector}`) }
}
const SURFACES = {
  cartridge: surfaces('source/css/cartridge-tokens.css', 'body.toybox-theme'),
  paper: surfaces('source/css/paper-stage.css', 'body.toybox-paper')
}

function themeColorMeta (content) {
  return { content, getAttribute () { return this.content }, setAttribute (key, value) { if (key === 'content') this.content = String(value) } }
}

// Runs the pre-paint script against a fake <html> whose server-rendered lang is en-GB.
function bootstrap ({ storage: seed = {}, prefersDark = false, configured = 'auto', paper = false, hideAside = false, throws = false, matchMedia = true, locale }) {
  const attributes = {}
  const classes = classList(hideAside ? ['hide-aside'] : [])
  const pug = rendered(configured, paper, locale)
  const meta = themeColorMeta(serverThemeColor(configured, paper))
  const root = { lang: 'en-GB', classList: classes, setAttribute (key, value) { attributes[key] = String(value) } }
  const context = { document: { documentElement: root, querySelector: selector => (selector === THEME_COLOR ? meta : null) } }
  context.window = context
  const local = storage(seed)
  Object.defineProperty(context, 'localStorage', { get () { if (throws) throw new Error('SecurityError'); return local } })
  if (matchMedia) context.matchMedia = () => ({ matches: prefersDark })
  // Inline each '!{expression}' the way Pug renders it.
  const source = bootstrapSource.replace(/'!\{([^}]+)\}'/g, (_, expression) => JSON.stringify(vm.runInContext(expression, pug)))
  vm.runInNewContext(source, context)
  return { attributes, classes, meta, root }
}

function runBootstrap (options) {
  const { attributes, classes, meta } = bootstrap(options)
  return { theme: attributes['data-theme'], mode: attributes['data-toybox-color-mode'], themeColor: meta.content, hideAside: classes.contains('hide-aside') }
}

// head/config.pug passes the configured default through unnormalized.
function runSettings ({ storage, prefersDark = false, configured = 'auto', paper = false }) {
  const meta = themeColorMeta(serverThemeColor(configured, paper))
  const runtime = settingsRuntime({ storage, prefersDark, defaultMode: configured, nodes: { [THEME_COLOR]: meta }, surface: SURFACES[paper ? 'paper' : 'cartridge'] })
  return { theme: runtime.attributes['data-theme'], mode: runtime.root.dataset.toyboxColorMode, themeColor: meta.content }
}

test('pre-paint color bootstrap resolves exactly what toybox-settings.js applies after load', () => {
  const stored = [null, '', 'light', 'dark', 'auto', 'sepia']
  const legacy = [null, 'light', '{"value":"dark","expiry":1}']
  const defaults = ['auto', 'dark', 'bogus', undefined]
  let cases = 0

  stored.forEach(mode => legacy.forEach(theme => defaults.forEach(configured => [false, true].forEach(prefersDark => [false, true].forEach(paper => {
    const options = { storage: { 'toybox-color-mode': mode, theme }, configured, prefersDark, paper }
    assert.deepEqual(runBootstrap(options), Object.assign(runSettings(options), { hideAside: false }), JSON.stringify(options))
    cases++
  })))))
  assert.equal(cases, 288)
})

test('pre-paint bootstrap restores the saved reading layout like main.js and never throws', () => {
  assert.equal(runBootstrap({ storage: { 'toybox-aside': 'hide' } }).hideAside, true)
  assert.equal(runBootstrap({ storage: { 'toybox-aside': 'show' }, hideAside: true }).hideAside, false)
  assert.equal(runBootstrap({ hideAside: true }).hideAside, true)
  assert.equal(runBootstrap({}).hideAside, false)

  assert.deepEqual(runBootstrap({ throws: true, configured: 'dark' }), { theme: 'dark', mode: 'dark', themeColor: SURFACES.cartridge.dark, hideAside: false })
  assert.deepEqual(runBootstrap({ matchMedia: false }), { theme: 'light', mode: 'auto', themeColor: SURFACES.cartridge.light, hideAside: false })
})

test('pre-paint bootstrap sets lang from a saved locale exactly as toybox-settings.js normalizes it', () => {
  // An unknown saved value falls back to the site default (toybox_locale), the same on both sides.
  for (const site of ['zh-CN', 'en', 'zh-TW']) {
    for (const locale of ['en', 'zh-CN', 'zh-TW', 'zh_cn', 'zh-cn', 'zh_tw', 'zh-tw', 'ZH-TW', 'fr', 'zh-Hant']) {
      const { attributes, root } = bootstrap({ storage: { 'toybox-locale': locale }, locale: site })
      const runtime = settingsRuntime({ storage: { 'toybox-locale': locale }, defaultLocale: site })
      assert.equal(root.lang, runtime.root.lang, site + ' ' + locale)
      assert.equal(attributes['data-toybox-locale'], runtime.root.dataset.toyboxLocale, site + ' ' + locale)
    }
  }
  assert.equal(bootstrap({ storage: { 'toybox-locale': 'fr' }, locale: 'en' }).root.lang, 'en')
  // Nothing saved, or storage blocked: the server-rendered lang stands until the runtime applies the site default.
  for (const options of [{}, { storage: { 'toybox-locale': '' } }, { throws: true, storage: { 'toybox-locale': 'en' } }]) {
    const { attributes, root } = bootstrap(options)
    assert.equal(root.lang, 'en-GB', JSON.stringify(options))
    assert.equal(attributes['data-toybox-locale'], undefined)
  }
})

test('without script, theme-color is the surface of the theme the server renders', () => {
  // A dark configured default renders data-theme="dark"; auto starts light, as it cannot read the system theme.
  for (const paper of [false, true]) {
    const skin = SURFACES[paper ? 'paper' : 'cartridge']
    for (const configured of ['auto', 'light', 'dark', 'bogus', undefined]) {
      const theme = rendered(configured, paper).toyboxInitialTheme
      assert.equal(theme, configured === 'dark' ? 'dark' : 'light')
      assert.equal(serverThemeColor(configured, paper), skin[theme], `${configured} ${paper ? 'paper' : 'cartridge'}`)
    }
  }
  // With script, the visitor's saved choice still wins over a dark default.
  assert.equal(runBootstrap({ configured: 'dark', storage: { 'toybox-color-mode': 'light' } }).themeColor, SURFACES.cartridge.light)
  assert.equal(runBootstrap({ configured: 'dark', paper: true, prefersDark: false, storage: { 'toybox-color-mode': 'auto' } }).themeColor, SURFACES.paper.light)
})

test('one theme-color meta follows the resolved theme and the live skin surface', () => {
  assert.equal((head.match(/meta\(name='theme-color'/g) || []).length, 1)
  assert.ok(head.indexOf("meta(name='theme-color'") < head.indexOf('script.'), 'the pre-paint script must find the meta')

  const meta = themeColorMeta(SURFACES.cartridge.light)
  const surface = Object.assign({}, SURFACES.cartridge)
  const runtime = settingsRuntime({ nodes: { [THEME_COLOR]: meta }, surface })
  runtime.settings.applyColorMode('dark', false)
  assert.equal(meta.content, SURFACES.cartridge.dark)
  // A palette override in custom CSS is what the browser UI picks up.
  surface.light = '#fafafa'
  runtime.settings.applyColorMode('light', false)
  assert.equal(meta.content, '#fafafa')

  const tokens = read('source/css/cartridge-tokens.css')
  assert.match(tokens, /html\[data-theme='light'\] \{ color-scheme: light; \}/)
  assert.match(tokens, /html\[data-theme='dark'\] \{ color-scheme: dark; \}/)
})

// The one-line rules of a stylesheet (media-wrapped ones too) as selector lists and declaration maps.
function cssRules (css) {
  return [...css.matchAll(/([^{};\n]+?)\s*\{([^{}]*)\}/g)].map(([, selectors, body]) => ({
    selectors: selectors.trim().split(/\s*,\s*/),
    declarations: Object.fromEntries(body.split(';').map(part => part.trim()).filter(Boolean).map(part => [part.slice(0, part.indexOf(':')).trim(), part.slice(part.indexOf(':') + 1).trim()]))
  }))
}

test('viewport-fit=cover comes with safe-area insets that are zero on screens without them', () => {
  assert.match(head, /meta\(name='viewport' content='[^']*viewport-fit=cover/)
  const rules = cssRules(read('source/css/toybox-theme.css'))
  const insets = rules.filter(rule => Object.values(rule.declarations).some(value => value.includes('safe-area-inset')))
  // Bare env() values only, each on its own side: nothing moves where every inset is 0. The one exception is the
  // short-screen nav, which scrolls inside #body-wrap's inset padding and reaches back out to both screen edges;
  // with every inset at 0 its calc() values are its plain 0 and 100% (test/safe-area-nav.test.js).
  for (const rule of insets) {
    for (const [property, value] of Object.entries(rule.declarations)) {
      if (!value.includes('safe-area-inset')) continue
      if (property === 'left' || property === 'width') {
        assert.ok(rule.selectors.every(selector => / #nav$/.test(selector)), `${rule.selectors.join(', ')} { ${property}: ${value} }`)
        assert.match(value, /^calc\(/)
        continue
      }
      const side = (value.match(/^env\(safe-area-inset-(top|right|bottom|left)\)$/) || [])[1]
      assert.equal(side, property.split('-')[1], `${rule.selectors.join(', ')} { ${property}: ${value} }`)
    }
  }
  const inset = (selector, ...properties) => properties.every(property => insets.some(rule => rule.selectors.includes(selector) && property in rule.declarations))

  // The in-flow page keeps out of the notches and the home indicator.
  assert.ok(inset('body.toybox-theme #body-wrap', 'padding-left', 'padding-right', 'padding-bottom'))
  // Every fixed state of the nav, and only those, moves its contents in (the in-flow nav already sits in #body-wrap).
  const fixedNav = new Set(rules.filter(rule => rule.declarations.position === 'fixed').flatMap(rule => rule.selectors).filter(selector => / #nav$/.test(selector)))
  assert.ok(fixedNav.size >= 2)
  const navInsets = (child, property) => new Set(insets.filter(rule => property in rule.declarations).flatMap(rule => rule.selectors).filter(selector => selector.endsWith(' ' + child)).map(selector => selector.slice(0, -child.length - 1)))
  assert.deepEqual(navInsets('#blog-info', 'margin-left'), fixedNav)
  assert.deepEqual(navInsets('#menus', 'margin-right'), fixedNav)
  // Controls pinned to an edge.
  assert.ok(inset('body.toybox-theme #rightside', 'margin-right', 'margin-bottom'))
  assert.ok(inset('body.toybox-post .exit-readmode', 'margin-top', 'margin-right'))
  assert.ok(inset('body.toybox-theme #sidebar-menus', 'padding-right', 'padding-bottom'))
  assert.ok(inset('body.toybox-post #card-toc.pixel-manual-index', 'margin-right'))
})

test('head renders the bootstrap before one bundled stylesheet and gates home-only assets', () => {
  const bootstrap = head.indexOf('script.')
  const firstStylesheet = head.indexOf("link(rel='stylesheet'")

  assert.ok(head.indexOf("classList.add('toybox-js')") < bootstrap)
  assert.ok(bootstrap < firstStylesheet)
  // The main bundle, the home bundle, and the opt-in paper skin, which must stay last.
  assert.equal((head.match(/link\(rel='stylesheet'/g) || []).length, 3)
  assert.match(head, /link\(rel='stylesheet' href=toybox_asset\(theme\.asset\.main_css\)\)\nif is_home\(\)\n {2}link\(rel='stylesheet' href=toybox_asset\('\/css\/toybox-home\.css'\)\)\nif toyboxPaper\n {2}link\(rel='stylesheet' href=toybox_asset\('\/css\/paper-stage\.css'\)\)\n/)
  assert.match(head, /if is_home\(\) \|\| toyboxCollectionView\n {2}link\(rel='preload' as='font'/)
  assert.doesNotMatch(head, /fusion-pixel-fonts\.css|fancybox_css|fontawesome/)

  const bundle = read('source/css/index.styl')
  // The forced-colours overrides close the bundle, after every rule they replace.
  assert.match(bundle, /@import 'pixel-icons\.css'\n@import 'cartridge-tokens\.css'\n@import 'toybox-theme\.css'\n@import 'toybox-settings\.css'\n(?:\/\/.*\n)?@import 'toybox-forced-colors\.css'\n$/)
  const homeBundle = read('source/css/toybox-home.styl')
  assert.match(homeBundle, /@import 'home-toybox\.css'\n@import 'cartridge-tilt\.css'\n@import 'sprite-lab\.css'\n$/)
})

test('canonical and og:url use the slash form of the URL even when permalinks keep index.html', () => {
  assert.match(head, /link\(rel='canonical' href=urlNoIndex\(null, false, config\.pretty_urls\.trailing_html\)\)/)

  const { urlNoIndex } = loadHexo('scripts/helpers/page.js').helpers
  const canonical = (url, trailingHtml = true) => urlNoIndex.call({ url }, null, false, trailingHtml)
  assert.equal(canonical('https://example.com/index.html'), 'https://example.com/')
  assert.equal(canonical('https://example.com/2026/01/02/post/index.html'), 'https://example.com/2026/01/02/post/')
  assert.equal(canonical('https://example.com/404.html'), 'https://example.com/404.html')
  assert.equal(canonical('https://example.com/about.html', false), 'https://example.com/about')

  let options
  compile('layout/includes/head/Open_Graph.pug')({
    page: { cover_type: 'img' },
    theme: { avatar: { img: '/img/avatar.png' } },
    config: { pretty_urls: { trailing_index: true, trailing_html: true } },
    is_post: () => true,
    toybox_cover: () => '/img/sleeve.jpg',
    full_url_for: value => 'https://example.com' + value,
    urlNoIndex: (url, trailingIndex, trailingHtml) => urlNoIndex.call({ url: 'https://example.com/2026/01/02/post/index.html' }, url, trailingIndex, trailingHtml),
    toybox_meta_description: () => 'Summary',
    open_graph: value => { options = value; return '' }
  })
  assert.equal(options.url, 'https://example.com/2026/01/02/post/')
})
