'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const vm = require('node:vm')
const { classList, read, section, settingsRuntime, storage } = require('./helpers')

const head = read('layout/includes/head.pug')
const defaultBlock = head.match(/^-\n((?: {2}.+\n)+)/m)[1]
const bootstrapSource = head.match(/^script\.\n((?: {2}.*\n)+)/m)[1].replace(/^ {2}/gm, '')
const THEME_COLOR = 'meta[name="theme-color"]'

// The head's Pug variables as rendered for a configured default and skin.
function rendered (configured, paper = false) {
  const context = { theme: { toybox: { settings: { color_mode: { default: configured } } } }, toyboxPaper: paper }
  vm.runInNewContext(defaultBlock, context)
  return context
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
function bootstrap ({ storage: seed = {}, prefersDark = false, configured = 'auto', paper = false, hideAside = false, throws = false, matchMedia = true }) {
  const attributes = {}
  const classes = classList(hideAside ? ['hide-aside'] : [])
  const pug = rendered(configured, paper)
  const meta = themeColorMeta(pug.toyboxSurface.light)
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
  const meta = themeColorMeta(rendered(configured, paper).toyboxSurface.light)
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
  for (const locale of ['en', 'zh-CN', 'zh-TW', 'zh_cn', 'zh-cn', 'zh_tw', 'zh-tw', 'ZH-TW', 'fr', 'zh-Hant']) {
    const { attributes, root } = bootstrap({ storage: { 'toybox-locale': locale } })
    const runtime = settingsRuntime({ storage: { 'toybox-locale': locale } })
    assert.equal(root.lang, runtime.root.lang, locale)
    assert.equal(attributes['data-toybox-locale'], runtime.root.dataset.toyboxLocale, locale)
  }
  // Nothing saved, or storage blocked: the server-rendered lang stands until the runtime applies the site default.
  for (const options of [{}, { storage: { 'toybox-locale': '' } }, { throws: true, storage: { 'toybox-locale': 'en' } }]) {
    const { attributes, root } = bootstrap(options)
    assert.equal(root.lang, 'en-GB', JSON.stringify(options))
    assert.equal(attributes['data-toybox-locale'], undefined)
  }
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
  assert.match(bundle, /@import 'pixel-icons\.css'\n@import 'cartridge-tokens\.css'\n@import 'toybox-theme\.css'\n@import 'toybox-settings\.css'\n$/)
  const homeBundle = read('source/css/toybox-home.styl')
  assert.match(homeBundle, /@import 'home-toybox\.css'\n@import 'cartridge-tilt\.css'\n@import 'sprite-lab\.css'\n$/)
})
