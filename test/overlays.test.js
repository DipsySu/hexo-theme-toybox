'use strict'

// Focus, inertness and Esc handling of the settings panel and the search dialog,
// run against a small fake DOM.
const assert = require('node:assert/strict')
const vm = require('node:vm')
const test = require('node:test')
const { CustomEvent, classList, clock, eventTarget, read, storage } = require('./helpers')

function fakeDocument () {
  const document = eventTarget({ readyState: 'complete', activeElement: null, dispatchEvent () {} })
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
      style: { setProperty (name, value) { this[name] = value } },
      textContent: '',
      classList: classList(),
      attributes,
      setAttribute (key, value) { attributes[key] = String(value) },
      getAttribute (key) { return key in attributes ? attributes[key] : null },
      hasAttribute (key) { return key in attributes },
      removeAttribute (key) { delete attributes[key] },
      getClientRects () { return this.visible ? [{}] : [] },
      getBoundingClientRect () { return { top: 0, right: 0, bottom: 0, left: 0 } },
      querySelector () { return null },
      querySelectorAll () { return [] },
      focus (options) { document.activeElement = this; this.focusOptions = options },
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
  Object.assign(document, {
    getElementById: id => byId[id] || null,
    querySelector: () => null,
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
  return { document, button, close, option, panel, outside, settings: context.ToyboxSettings }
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
    getComputedStyle: el => ({ animationDuration: el.classList.contains('is-closing') ? '0.16s' : '0s' }),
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

test('search falls back to its trigger when the opener was the page or has gone away', () => {
  const { document, opener, trigger, closeButton, key } = searchRuntime()
  trigger.emit('click')
  key('Escape')
  assert.equal(document.activeElement, trigger)

  opener.focus()
  trigger.emit('click')
  opener.visible = false
  closeButton.emit('click')
  assert.equal(document.activeElement, trigger)
})

test('search fades out before hiding and locks scrolling without moving the page', () => {
  const { document, timers, dialog, trigger, key } = searchRuntime()
  const root = document.documentElement
  // fetchData keeps its own 12s abort timer running; only the exit timer matters here.
  const exitTimers = () => [...timers.timers.values()].filter(timer => timer.delay !== 12000)
  trigger.emit('click')
  assert.equal(root.classList.contains('toybox-search-open'), true)
  // A 16px classic scrollbar: its gutter is kept so nothing shifts sideways.
  assert.equal(root.style.overflow, 'hidden')
  assert.equal(root.style.scrollbarGutter, 'stable')
  assert.equal(document.body.style.paddingRight, undefined)

  key('Escape')
  assert.equal(root.classList.contains('toybox-search-open'), false)
  assert.equal(root.style.overflow, undefined)
  assert.equal(root.style.scrollbarGutter, undefined)
  assert.equal(dialog.classList.contains('is-closing'), true)
  assert.equal(dialog.classList.contains('is-open'), true)
  assert.equal(dialog.hasAttribute('inert'), true)
  dialog.emit('animationend', { target: {} })
  assert.equal(dialog.classList.contains('is-open'), true, 'a descendant animation does not end the exit')
  dialog.emit('animationend', { target: dialog })
  assert.equal(dialog.classList.contains('is-open'), false)
  assert.equal(dialog.classList.contains('is-closing'), false)
  assert.equal(dialog.hasAttribute('inert'), false)
  assert.equal(exitTimers().length, 0)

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
  const { document, trigger, closeButton } = searchRuntime({ gutter: false })
  document.body.style.paddingRight = '4px'
  trigger.emit('click')
  assert.equal(document.documentElement.style.overflow, 'hidden')
  assert.equal(document.body.style.paddingRight, '16px')
  assert.equal(document.documentElement.style.scrollbarGutter, undefined)
  closeButton.emit('click')
  assert.equal(document.body.style.paddingRight, '4px')
})

test('search adds no gutter when the page has no classic scrollbar', () => {
  const { context, document, trigger } = searchRuntime()
  context.innerWidth = 1024
  trigger.emit('click')
  assert.equal(document.documentElement.style.overflow, 'hidden')
  assert.equal(document.documentElement.style.scrollbarGutter, undefined)
  assert.equal(document.body.style.paddingRight, undefined)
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
