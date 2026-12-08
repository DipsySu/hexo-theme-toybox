'use strict'

// Focus, inertness and Esc handling of the settings panel, the search dialog and the
// other page layers, run against a small fake DOM.
const assert = require('node:assert/strict')
const vm = require('node:vm')
const test = require('node:test')
const { CustomEvent, classList, clock, eventTarget, read, section, storage } = require('./helpers')

// A key event as the page handlers see it.
function escape (extra = {}) {
  return Object.assign({ key: 'Escape', defaultPrevented: false, preventDefault () { this.defaultPrevented = true } }, extra)
}

function fakeDocument () {
  const document = eventTarget({ readyState: 'complete', activeElement: null, dispatchEvent () {} })
  // Capture listeners run before the bubbling ones, as for a key event aimed at an element.
  const capture = new Map()
  const bubble = { add: document.addEventListener, remove: document.removeEventListener, emit: document.emit }
  const capturing = options => options === true || Boolean(options && options.capture)
  Object.assign(document, {
    addEventListener (type, fn, options) {
      if (capturing(options)) capture.set(type, [...(capture.get(type) || []), fn])
      else bubble.add(type, fn)
    },
    removeEventListener (type, fn, options) {
      if (capturing(options)) capture.set(type, (capture.get(type) || []).filter(other => other !== fn))
      else bubble.remove(type, fn)
    },
    emit (type, event = { type }) {
      for (const fn of capture.get(type) || []) fn(event)
      bubble.emit(type, event)
    }
  })
  const make = (tag, props = {}) => {
    const attributes = {}
    const el = eventTarget(Object.assign({
      tagName: tag,
      nodeType: 1,
      isConnected: true,
      visible: true,
      parent: null,
      children: [],
      dataset: {},
      style: { setProperty (name, value) { this[name] = value }, removeProperty (name) { delete this[name] } },
      textContent: '',
      classList: classList(),
      attributes,
      setAttribute (key, value) { attributes[key] = String(value) },
      getAttribute (key) { return key in attributes ? attributes[key] : null },
      hasAttribute (key) { return key in attributes },
      removeAttribute (key) { delete attributes[key] },
      // visible: false is display: none (no boxes); focusable: false keeps the boxes, as
      // visibility: hidden does. Neither takes focus.
      focusable: true,
      getClientRects () { return this.visible ? [{}] : [] },
      getBoundingClientRect () { return { top: 0, right: 0, bottom: 0, left: 0 } },
      querySelector () { return null },
      querySelectorAll () { return [] },
      focus (options) {
        if (!this.visible || !this.focusable) return
        document.activeElement = this
        this.focusOptions = options
      },
      contains (other) { for (let node = other; node; node = node.parent) if (node === this) return true; return false },
      append (...nodes) { nodes.forEach(node => { node.parent = this; this.children.push(node) }) }
    }, props))
    return el
  }
  const html = make('HTML')
  const body = make('BODY')
  html.append(body)
  html.clientWidth = 1024
  Object.assign(document, { documentElement: html, body, make })
  document.activeElement = body
  return document
}

// source/js/toybox-settings.js with a real panel, gear and close button.
function settingsRuntime () {
  const document = fakeDocument()
  const { body, make } = document
  const button = make('BUTTON', { id: 'toybox-preferences-btn' })
  const close = make('BUTTON', { id: 'toybox-preferences-close' })
  const option = make('BUTTON')
  const panel = make('ASIDE', { id: 'toybox-preferences-panel', hidden: true, offsetWidth: 400, offsetHeight: 480 })
  panel.append(close, option)
  panel.querySelector = selector => selector === 'button' ? close : null
  const outside = make('A')
  body.append(button, panel, outside)
  const byId = { 'toybox-preferences-btn': button, 'toybox-preferences-close': close, 'toybox-preferences-panel': panel }
  const found = {}
  Object.assign(document, {
    getElementById: id => byId[id] || null,
    querySelector: selector => found[selector] || null,
    querySelectorAll: () => []
  })
  const context = eventTarget({
    console,
    CustomEvent,
    document,
    localStorage: storage(),
    innerWidth: 1280,
    innerHeight: 800,
    MutationObserver: class { observe () {} },
    GLOBAL_CONFIG: { toybox: {} },
    matchMedia: () => eventTarget({ matches: false }),
    requestAnimationFrame: () => 0
  })
  context.window = context
  vm.runInNewContext(read('source/js/toybox-settings.js'), context, { filename: 'toybox-settings.js' })
  return { document, found, button, close, option, panel, outside, settings: context.ToyboxSettings }
}

test('closing an already hidden settings panel leaves focus where it is', () => {
  const { document, button, outside, settings } = settingsRuntime()
  outside.focus()
  settings.closePanel()
  assert.equal(document.activeElement, outside)
  assert.equal(button.getAttribute('aria-expanded'), null)
})

test('the gear gets focus back only when focus was inside the closing panel', () => {
  const { document, button, close, option, panel, outside, settings } = settingsRuntime()
  button.emit('click')
  assert.equal(panel.hidden, false)
  assert.equal(button.getAttribute('aria-expanded'), 'true')
  assert.equal(document.activeElement, close)

  option.focus()
  close.emit('click')
  assert.equal(panel.hidden, true)
  assert.equal(document.activeElement, button)
  assert.equal(button.focusOptions.preventScroll, true)

  // Another overlay (search, read mode, sprite lab) closes the panel after taking focus.
  button.emit('click')
  outside.focus()
  settings.closePanel()
  assert.equal(panel.hidden, true)
  assert.equal(button.getAttribute('aria-expanded'), 'false')
  assert.equal(document.activeElement, outside)
})

test('Esc closes the settings panel unless a layer above it has the key', () => {
  const { document, found, button, panel } = settingsRuntime()
  button.emit('click')
  document.emit('keydown', escape({ defaultPrevented: true }))
  assert.equal(panel.hidden, false, 'search handled this Esc first')
  found['.fancybox__container'] = {}
  document.emit('keydown', escape())
  assert.equal(panel.hidden, false, 'the lightbox closes first')
  delete found['.fancybox__container']
  const event = escape()
  document.emit('keydown', event)
  assert.equal(panel.hidden, true)
  assert.equal(event.defaultPrevented, true, 'handlers registered later leave it alone')
})

// source/js/search/local-search.js (the dialog wiring) over a fake page.
function searchRuntime ({ closePanel, gutter = true, saveData = false } = {}) {
  const document = fakeDocument()
  const { body, make } = document
  const timers = clock()
  const sidebar = make('DIV', { id: 'sidebar' })
  const bodyWrap = make('DIV', { id: 'body-wrap' })
  const rightside = make('DIV', { id: 'rightside' })
  const alreadyInert = make('SECTION')
  alreadyInert.setAttribute('inert', '')
  const host = make('DIV')
  const search = make('DIV', { id: 'local-search' })
  const dialog = make('DIV')
  const input = make('INPUT', { value: '' })
  const closeButton = make('BUTTON')
  const mask = make('DIV', { id: 'search-mask' })
  const trigger = make('A')
  const opener = make('A')
  dialog.append(closeButton, input)
  search.append(dialog, mask)
  host.append(search)
  bodyWrap.append(trigger, opener)
  body.append(sidebar, bodyWrap, rightside, alreadyInert, host)
  dialog.closest = selector => selector === 'body > *' ? host : null
  dialog.querySelectorAll = () => [closeButton, input]
  // The page is 1024px wide inside the window; with the default innerWidth of 1040 that is
  // a 16px classic scrollbar, which hiding the overflow gives back unless the gutter stays.
  const root = document.documentElement
  root.getBoundingClientRect = () => {
    const keepsGutter = gutter && root.style.scrollbarGutter === 'stable'
    return { width: root.style.overflow === 'hidden' && !keepsGutter ? context.innerWidth : 1024 }
  }
  const byId = {
    'local-search-stats-wrap': make('DIV'),
    'search-mask': mask,
    'loading-database': make('DIV'),
    'search-error': make('DIV'),
    'search-retry': make('BUTTON'),
    'local-search-results': make('DIV')
  }
  const selectors = {
    '#local-search-input input': input,
    '#local-search .search-dialog': dialog,
    '#local-search .search-close-button': closeButton,
    '#search-button > .search': trigger
  }
  Object.assign(document, {
    getElementById: id => byId[id] || null,
    querySelector: selector => selectors[selector] || null
  })
  const requests = []
  const context = eventTarget(Object.assign({
    console,
    document,
    URL,
    Event: class { constructor (type) { this.type = type } },
    AbortController,
    location: { origin: 'https://example.test', href: 'https://example.test/' },
    navigator: saveData ? { connection: { saveData: true } } : {},
    dispatchEvent () {},
    innerWidth: 1040,
    getComputedStyle: el => ({ animationDuration: el.classList.contains('is-closing') ? '0.16s' : '0s', backgroundColor: el === body ? 'rgb(255, 255, 255)' : 'rgba(0, 0, 0, 0)' }),
    fetch: (url, options) => { requests.push({ url, options }); return new Promise(() => {}) },
    GLOBAL_CONFIG: { localSearch: { path: '/search.json', top_n_per_article: 1, preload: false, languages: { hits_empty: '', hits_stats: '' } } },
    ToyboxSettings: { closePanel: closePanel || (() => {}) }
  }, timers.globals))
  context.window = context
  vm.runInNewContext(read('source/js/search/local-search.js'), context, { filename: 'local-search.js' })
  const key = (name, extra = {}) => {
    const event = Object.assign({ key: name, defaultPrevented: false, preventDefault () { this.defaultPrevented = true } }, extra)
    document.emit('keydown', event)
    return event
  }
  return { context, document, timers, requests, dialog, input, mask, trigger, opener, closeButton, page: [sidebar, bodyWrap, rightside], alreadyInert, host, key }
}

test('search records its opener before the settings panel moves focus, and returns there', () => {
  let runtime
  runtime = searchRuntime({ closePanel: () => runtime.trigger.focus() })
  const { document, dialog, input, opener, trigger, page, alreadyInert, host, key } = runtime
  opener.focus()
  trigger.emit('click')
  assert.equal(dialog.classList.contains('is-open'), true)
  assert.equal(dialog.getAttribute('aria-hidden'), 'false')
  assert.equal(document.activeElement, input)
  // Tab can no longer leave the dialog: everything else is inert, nothing else is touched.
  page.forEach(el => assert.equal(el.hasAttribute('inert'), true))
  assert.equal(host.hasAttribute('inert'), false)

  key('Escape')
  assert.equal(dialog.getAttribute('aria-hidden'), 'true')
  page.forEach(el => assert.equal(el.hasAttribute('inert'), false))
  assert.equal(alreadyInert.hasAttribute('inert'), true)
  assert.equal(document.activeElement, opener)
  assert.equal(opener.focusOptions.preventScroll, true)
})

test('search falls back to its trigger when the opener was the page or can no longer take focus', () => {
  const { document, opener, trigger, closeButton, key } = searchRuntime()
  trigger.emit('click')
  key('Escape')
  assert.equal(document.activeElement, trigger)

  opener.focus()
  trigger.emit('click')
  opener.visible = false
  closeButton.emit('click')
  assert.equal(document.activeElement, trigger)

  // A link in the contents overlay, which closed on the way (visibility: hidden keeps its boxes).
  opener.visible = true
  opener.focus()
  trigger.emit('click')
  opener.focusable = false
  assert.equal(opener.getClientRects().length, 1)
  closeButton.emit('click')
  assert.equal(document.activeElement, trigger)
  assert.equal(trigger.focusOptions.preventScroll, true)
})

test('search fades out before hiding and locks scrolling without moving the page', () => {
  const { document, timers, dialog, trigger, key } = searchRuntime()
  const root = document.documentElement
  // fetchData keeps its own 12s abort timer running; only the exit timer matters here.
  const exitTimers = () => [...timers.timers.values()].filter(timer => timer.delay !== 12000)
  trigger.emit('click')
  assert.equal(root.classList.contains('toybox-search-open'), true)
  // A 16px classic scrollbar: its gutter is kept so nothing shifts sideways, and the canvas,
  // the only thing that paints there, gets the page's colour to dim with the mask.
  assert.equal(root.style.overflow, 'hidden')
  assert.equal(root.style.scrollbarGutter, 'stable')
  assert.equal(document.body.style.paddingRight, undefined)
  assert.equal(root.classList.contains('toybox-gutter-paint'), true)
  assert.equal(root.style['--toybox-page-paint'], 'rgb(255, 255, 255)')

  key('Escape')
  assert.equal(root.classList.contains('toybox-search-open'), false)
  assert.equal(dialog.classList.contains('is-closing'), true)
  assert.equal(dialog.classList.contains('is-open'), true)
  assert.equal(dialog.hasAttribute('inert'), true)
  // Scrolling stays locked, gutter shade included, until the exit is over.
  assert.equal(root.style.overflow, 'hidden')
  assert.equal(root.classList.contains('toybox-gutter-paint'), true)
  dialog.emit('animationend', { target: {} })
  assert.equal(dialog.classList.contains('is-open'), true, 'a descendant animation does not end the exit')
  dialog.emit('animationend', { target: dialog })
  assert.equal(dialog.classList.contains('is-open'), false)
  assert.equal(dialog.classList.contains('is-closing'), false)
  assert.equal(dialog.hasAttribute('inert'), false)
  assert.equal(exitTimers().length, 0)
  assert.equal(root.style.overflow, undefined)
  assert.equal(root.style.scrollbarGutter, undefined)
  assert.equal(root.classList.contains('toybox-gutter-paint'), false)
  assert.equal('--toybox-page-paint' in root.style, false)

  // Without animationend the timer, sized from the computed animation duration, hides it.
  trigger.emit('click')
  key('Escape')
  assert.deepEqual(exitTimers().map(timer => timer.delay), [210])
  timers.advance(210)
  assert.equal(dialog.classList.contains('is-open'), false)

  // Reopening mid-exit cancels the pending hide.
  trigger.emit('click')
  key('Escape')
  trigger.emit('click')
  assert.equal(dialog.classList.contains('is-closing'), false)
  timers.advance(500)
  assert.equal(dialog.classList.contains('is-open'), true)
  assert.equal(dialog.hasAttribute('inert'), false)
})

test('search pads the body by the scrollbar width where the gutter is not kept', () => {
  const { document, dialog, trigger, closeButton } = searchRuntime({ gutter: false })
  document.body.style.paddingRight = '4px'
  trigger.emit('click')
  assert.equal(document.documentElement.style.overflow, 'hidden')
  assert.equal(document.body.style.paddingRight, '16px')
  assert.equal(document.documentElement.style.scrollbarGutter, undefined)
  // The mask covers the whole width here: no gutter to paint.
  assert.equal(document.documentElement.classList.contains('toybox-gutter-paint'), false)
  closeButton.emit('click')
  dialog.emit('animationend', { target: dialog })
  assert.equal(document.body.style.paddingRight, '4px')
})

test('search adds no gutter when the page has no classic scrollbar', () => {
  const { context, document, trigger } = searchRuntime()
  context.innerWidth = 1024
  trigger.emit('click')
  assert.equal(document.documentElement.style.overflow, 'hidden')
  assert.equal(document.documentElement.style.scrollbarGutter, undefined)
  assert.equal(document.body.style.paddingRight, undefined)
  assert.equal(document.documentElement.classList.contains('toybox-gutter-paint'), false)
})

test('search downloads its index once the pointer, a finger or focus reaches the button', () => {
  const { requests, trigger } = searchRuntime()
  assert.equal(requests.length, 0, 'nothing is fetched while the page loads')
  trigger.emit('pointerenter')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].url, '/search.json')
  assert.equal(requests[0].options.cache, 'no-cache')
  trigger.emit('touchstart')
  trigger.emit('focusin')
  trigger.emit('click')
  assert.equal(requests.length, 1, 'the dialog shares the request already in flight')

  // Data Saver: only opening the dialog downloads the index.
  const saver = searchRuntime({ saveData: true })
  saver.trigger.emit('pointerenter')
  saver.trigger.emit('focusin')
  assert.equal(saver.requests.length, 0)
  saver.trigger.emit('click')
  assert.equal(saver.requests.length, 1)
})

test('index arrival and a pending debounce both wait for committed IME text', async () => {
  const { context, document, input, trigger, timers } = searchRuntime()
  const stats = document.getElementById('local-search-stats-wrap')
  context.GLOBAL_CONFIG.localSearch.languages.hits_empty = 'No hits: ${query}'
  context.dispatchEvent = event => context.emit(event.type, event)
  context.fetch = async () => ({ ok: true, text: async () => '[]' })
  const loaded = new Promise(resolve => context.addEventListener('search:loaded', resolve))
  trigger.emit('click')
  input.emit('compositionstart')
  input.value = 'piny'
  input.emit('input', { isComposing: true })
  await loaded
  assert.equal(stats.textContent, '')

  input.value = '拼'
  input.emit('compositionend')
  timers.advance(120)
  assert.equal(stats.textContent, 'No hits: 拼')

  input.emit('input', { isComposing: false })
  input.emit('compositionstart')
  input.value = '拼yin'
  input.emit('input', { isComposing: true })
  timers.advance(120)
  assert.equal(stats.textContent, 'No hits: 拼')
  input.value = '拼音'
  input.emit('compositionend')
  timers.advance(120)
  assert.equal(stats.textContent, 'No hits: 拼音')
})

test('Esc in search closes only the search: page handlers see it handled', () => {
  const { document, dialog, trigger, key } = searchRuntime()
  // Like main.js, registered when the page loads, long before the dialog opens.
  const seen = []
  document.addEventListener('keydown', event => seen.push(event.defaultPrevented))
  trigger.emit('click')
  assert.equal(key('Escape').defaultPrevented, true)
  assert.deepEqual(seen, [true])
  assert.equal(dialog.getAttribute('aria-hidden'), 'true')

  // While an IME composes, Esc belongs to the candidate list.
  trigger.emit('click')
  assert.equal(key('Escape', { isComposing: true }).defaultPrevented, false)
  assert.equal(dialog.getAttribute('aria-hidden'), 'false')
})

// The contents overlay main.js builds (scrollFnToDo), over a fake page.
function contentsRuntime () {
  const timers = clock()
  const rect = { top: 0, bottom: 20, height: 20 }
  const link = { focus () {}, getBoundingClientRect: () => rect }
  const content = { classList: classList(), querySelector: () => link, querySelectorAll: () => [], addEventListener () {}, getBoundingClientRect: () => ({ top: 0, bottom: 400 }), scrollTop: 0, clientHeight: 400 }
  const toc = { classList: classList(), querySelector: selector => selector === '.toc-content' ? content : null }
  const article = { querySelectorAll: () => [] }
  // As toybox-theme.css declares them: only is-open and is-closing carry transitions.
  const transitions = {
    'is-open': { transitionDuration: '0.16s, 0.16s', transitionDelay: '0s, 0s' },
    'is-closing': { transitionDuration: '0.16s, 0.16s, 0s', transitionDelay: '0s, 0s, 0.16s' }
  }
  const context = Object.assign({
    GLOBAL_CONFIG: { isAnchor: false, percent: { toc: false } },
    GLOBAL_CONFIG_SITE: { isToc: true },
    document: { body: { classList: classList() }, getElementById: id => ({ 'article-container': article, 'card-toc': toc })[id] || null, querySelectorAll: () => [] },
    btf: { throttle: fn => fn, isHidden: () => false },
    adjustMenu () {},
    innerWidth: 390,
    scrollY: 0,
    getComputedStyle: el => transitions[['is-closing', 'is-open'].find(name => el.classList.contains(name))] || { transitionDuration: '0s', transitionDelay: '0s' }
  }, timers.globals, eventTarget())
  context.window = context
  vm.runInNewContext(section('source/js/main.js', '  const scrollFnToDo = function () {', '  const rightSideFn = {') + '\nscrollFnToDo()', context)
  vm.runInNewContext(section('source/js/main.js', "  window.addEventListener('resize', () => {", "  document.getElementById('menu-mask').addEventListener"), context)
  return { toc, timers, contents: context.mobileToc, context }
}

test('widening the mobile contents overlay leaves the desktop rail open without modal state', () => {
  const { toc, timers, contents, context } = contentsRuntime()
  contents.open()
  context.innerWidth = 901
  context.emit('resize')
  assert.equal(toc.classList.contains('is-open'), false)
  assert.equal(toc.classList.contains('is-closing'), false)
  assert.equal(context.document.body.classList.contains('toybox-toc-open'), false)
  assert.equal(timers.timers.size, 0)
})

test('the contents overlay carries its fade-out class only while closing, so breakpoints never animate it', () => {
  const { toc, timers, contents } = contentsRuntime()
  const has = name => toc.classList.contains(name)
  contents.close()
  assert.equal(has('is-closing'), false, 'closing a closed overlay plays nothing')
  assert.equal(timers.timers.size, 0)

  contents.open()
  assert.equal(has('is-open'), true)
  contents.close()
  assert.equal(has('is-open'), false)
  assert.equal(has('is-closing'), true)
  // Held for the longest transition, the delayed visibility change, plus a frame or so.
  assert.deepEqual([...timers.timers.values()].map(timer => timer.delay), [210])
  timers.advance(210)
  assert.equal(has('is-closing'), false)

  // Reopening halfway through drops the fade-out at once and cancels its timer.
  contents.open()
  contents.close()
  timers.advance(60)
  contents.open()
  assert.equal(has('is-closing'), false)
  assert.equal(has('is-open'), true)
  assert.equal(timers.timers.size, 0)
})

test('closing the contents overlay reads the breakpoint while it is still open, so mobile Chromium fades it out', () => {
  const { toc, timers, contents, context } = contentsRuntime()
  // With a viewport meta, Chromium updates style to answer innerWidth. Read after is-open is gone, that update
  // settles the bare closed state, which has no transition, and is-closing then has nothing left to fade.
  let width = 390
  const reads = []
  Object.defineProperty(context, 'innerWidth', {
    get: () => { reads.push(toc.classList.contains('is-open') ? 'open' : 'closed'); return width },
    set: value => { width = value }
  })
  contents.open()
  reads.length = 0
  contents.close()
  assert.ok(reads.length > 0, 'the breakpoint decides whether the overlay fades')
  assert.deepEqual(reads.filter(state => state !== 'open'), [], 'no read waits until after is-open is removed')
  assert.equal(toc.classList.contains('is-closing'), true)
  timers.advance(210)

  // A closed overlay forces no style update at all.
  reads.length = 0
  contents.close()
  assert.deepEqual(reads, [])
})

test('the contents overlay styles keep every transition off its closed state', () => {
  const css = read('source/css/toybox-theme.css')
  const rule = selector => {
    const start = css.indexOf(selector + ' {')
    assert.ok(start >= 0, selector)
    return css.slice(start, css.indexOf('}', start))
  }
  // Crossing 900px swaps the sidebar card for this state; a transition here would play then.
  assert.doesNotMatch(rule('  body.toybox-post #card-toc.pixel-manual-index'), /transition/)
  assert.match(rule('  body.toybox-post #card-toc.pixel-manual-index.is-open'), /transition: opacity var\(--motion-fast\) var\(--ease-out\)/)
  assert.match(rule('  body.toybox-post #card-toc.pixel-manual-index.is-closing'), /visibility 0s linear var\(--motion-fast\)/)
})

// The Esc listener main.js registers first, over a fake page.
function mainEscape ({ readMode = false, toc = false, panelOpen = false, lightbox = false, drawer = false } = {}) {
  const calls = []
  const listeners = []
  const document = {
    addEventListener: (type, fn) => listeners.push(fn),
    getElementById: id => id === 'toybox-preferences-panel' ? { hidden: !panelOpen } : null,
    querySelector: selector => ({
      '.fancybox__container': lightbox && {},
      '.exit-readmode': readMode && { click: () => calls.push('exit read mode') },
      '#card-toc.is-open': toc && {}
    })[selector] || null
  }
  const window = { mobileToc: { close: restoreFocus => calls.push(['close toc', restoreFocus]) } }
  const sidebarFn = { close: restoreFocus => calls.push(['close drawer', restoreFocus]) }
  vm.runInNewContext(section('source/js/main.js', '  // One Esc closes one layer.', '  /**\n   * table overflow'), { document, window, mobileSidebarOpen: drawer, sidebarFn })
  assert.equal(listeners.length, 1)
  const press = extra => { const event = escape(extra); listeners[0](event); return event }
  return { calls, press }
}

test('main.js leaves Esc to the lightbox, search and an open settings panel', () => {
  for (const options of [{ lightbox: true }, { panelOpen: true }]) {
    const { calls, press } = mainEscape(Object.assign({ readMode: true, toc: true }, options))
    assert.equal(press().defaultPrevented, false)
    assert.deepEqual(calls, [], JSON.stringify(options))
  }
  const handled = mainEscape({ readMode: true })
  handled.press({ defaultPrevented: true })
  assert.deepEqual(handled.calls, [])

  const reading = mainEscape({ readMode: true, toc: true })
  assert.equal(reading.press().defaultPrevented, true)
  assert.deepEqual(reading.calls, ['exit read mode'])
  const contents = mainEscape({ toc: true })
  assert.equal(contents.press().defaultPrevented, true)
  assert.deepEqual(contents.calls, [['close toc', true]])
  const idle = mainEscape()
  assert.equal(idle.press().defaultPrevented, false)
  assert.deepEqual(idle.calls, [])
  // The open drawer covers reading mode and the contents, so it is the layer Esc closes.
  const drawer = mainEscape({ readMode: true, toc: true, drawer: true })
  assert.equal(drawer.press().defaultPrevented, true)
  assert.deepEqual(drawer.calls, [['close drawer', true]])
})

test('the sprite lab closes on Esc unless the lightbox or another layer has it', () => {
  const listeners = []
  const found = {}
  const closed = []
  const document = { addEventListener: (type, fn) => listeners.push(fn), querySelector: selector => found[selector] || null }
  const panel = { hidden: false }
  const closeButton = { click: () => closed.push(true) }
  vm.runInNewContext(section('source/js/pixel-anim-toggle.js', '    // Esc closes the lab', '    return panel\n'), { document, panel, closeButton })
  const press = extra => { const event = escape(extra); listeners.forEach(fn => fn(event)); return event }
  press({ defaultPrevented: true })
  found['.fancybox__container'] = {}
  press()
  assert.deepEqual(closed, [])
  delete found['.fancybox__container']
  assert.equal(press().defaultPrevented, true)
  assert.deepEqual(closed, [true])
  panel.hidden = true
  assert.equal(press().defaultPrevented, false)
})
