'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const vm = require('node:vm')
const { classList, compile, loadHexo, read, settingsRuntime, storage } = require('./helpers')

const head = read('layout/includes/head.pug')
const defaultBlock = head.match(/^-\n((?: {2}.+\n)+)/m)[1]
const bootstrapSource = head.match(/^script\.\n((?: {2}.*\n)+)/m)[1].replace(/^ {2}/gm, '')

function renderedDefault (configured) {
  const context = { theme: { toybox: { settings: { color_mode: { default: configured } } } } }
  vm.runInNewContext(defaultBlock + '\nresult = toyboxColorDefault', context)
  return context.result
}

function runBootstrap ({ storage: seed = {}, prefersDark = false, configured = 'auto', hideAside = false, throws = false, matchMedia = true }) {
  const attributes = {}
  const classes = classList(hideAside ? ['hide-aside'] : [])
  const context = { document: { documentElement: { classList: classes, setAttribute (key, value) { attributes[key] = String(value) } } } }
  context.window = context
  const local = storage(seed)
  Object.defineProperty(context, 'localStorage', { get () { if (throws) throw new Error('SecurityError'); return local } })
  if (matchMedia) context.matchMedia = () => ({ matches: prefersDark })
  const source = bootstrapSource.replace("'!{toyboxColorDefault}'", JSON.stringify(renderedDefault(configured)))
  vm.runInNewContext(source, context)
  return { theme: attributes['data-theme'], mode: attributes['data-toybox-color-mode'], hideAside: classes.contains('hide-aside') }
}

// head/config.pug passes the configured default through unnormalized.
function runSettings ({ storage, prefersDark = false, configured = 'auto' }) {
  const runtime = settingsRuntime({ storage, prefersDark, defaultMode: configured })
  return { theme: runtime.attributes['data-theme'], mode: runtime.root.dataset.toyboxColorMode }
}

test('pre-paint color bootstrap resolves exactly what toybox-settings.js applies after load', () => {
  const stored = [null, '', 'light', 'dark', 'auto', 'sepia']
  const legacy = [null, 'light', '{"value":"dark","expiry":1}']
  const defaults = ['auto', 'dark', 'bogus', undefined]
  let cases = 0

  stored.forEach(mode => legacy.forEach(theme => defaults.forEach(configured => [false, true].forEach(prefersDark => {
    const options = { storage: { 'toybox-color-mode': mode, theme }, configured, prefersDark }
    assert.deepEqual(runBootstrap(options), Object.assign(runSettings(options), { hideAside: false }), JSON.stringify(options))
    cases++
  }))))
  assert.equal(cases, 144)
})

test('pre-paint bootstrap restores the saved reading layout like main.js and never throws', () => {
  assert.equal(runBootstrap({ storage: { 'toybox-aside': 'hide' } }).hideAside, true)
  assert.equal(runBootstrap({ storage: { 'toybox-aside': 'show' }, hideAside: true }).hideAside, false)
  assert.equal(runBootstrap({ hideAside: true }).hideAside, true)
  assert.equal(runBootstrap({}).hideAside, false)

  assert.deepEqual(runBootstrap({ throws: true, configured: 'dark' }), { theme: 'dark', mode: 'dark', hideAside: false })
  assert.deepEqual(runBootstrap({ matchMedia: false }), { theme: 'light', mode: 'auto', hideAside: false })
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
