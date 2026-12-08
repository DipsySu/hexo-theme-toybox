'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { CustomEvent, classList, evaluate, loadHexo, read, section, storage } = require('./helpers')
const ANIM = 'source/js/pixel-anim-toggle.js'
// setupToyboxPageMotion with the motion timing helpers it reads CSS durations through.
const pageMotion = context => evaluate(section(ANIM, '  // Milliseconds until el', '  // Colour and gradient thumbnails') + section(ANIM, '  function rackTrack', '  function enhanceToyboxHome'), context, 'setupToyboxPageMotion')

function guard(panels = []) {
  const ctx = { document: { querySelectorAll: () => panels }, getComputedStyle: panel => ({ visibility: panel.visibility || 'visible' }) }
  return evaluate(section(ANIM, '  function toyboxShortcutsBlocked', '  function setupToyboxCarousel'), ctx, 'toyboxShortcutsBlocked')
}

test('page shortcuts stay active on the rack but suspend in overlays and controls', () => {
  assert.equal(guard()({}), false)
  for (const event of [{ isComposing: true }, { ctrlKey: true }, { defaultPrevented: true }, { target: { closest: () => ({}) } }, { target: { isContentEditable: true } }]) assert.equal(guard()(event), true)
  const panel = { hidden: false, getAttribute: () => 'false', getClientRects: () => [{}] }
  assert.equal(guard([panel])({}), true)
  assert.equal(guard([{ ...panel, hidden: true }])({}), false)
  assert.equal(guard([{ ...panel, getAttribute: () => 'true' }])({}), false)
  assert.equal(guard([{ ...panel, getClientRects: () => [] }])({}), false)
  const rackButton = { closest: () => ({}) }
  assert.equal(guard()({ key: 'ArrowRight', target: rackButton }), false)
  assert.equal(guard()({ key: 'a', target: rackButton }), true)
  assert.equal(guard([panel])({ key: 'ArrowRight', target: rackButton }), true)
})

test('AJAX pagination refreshes lazy images after inserting the new rack', () => {
  const replacement = section(ANIM, 'recentPosts.replaceWith', 'function enhanceToyboxHome')
  assert.match(replacement, /enhancePixelUi\(\)[\s\S]*lazyLoadInstance\.update\(\)/)
})

test('successful pagination still settles and announces arrival when session storage is blocked', () => {
  const events = []
  const attributes = {}
  const classes = classList(['toybox-page-leaving'])
  const pagination = {
    dataset: { totalPages: '13', toyboxMotionReady: '1' },
    classList: { add() {}, remove() {} },
    setAttribute: (key, value) => { attributes[key] = value }
  }
  const body = {
    dataset: { toyboxPageDirection: 'next' },
    classList: classes,
    querySelector: () => ({ setAttribute() {} })
  }
  const context = {
    TOYBOX_PAGE_MOTION_KEY: 'direction',
    sessionStorage: { getItem() { throw new Error('Storage blocked') } },
    window: { setTimeout() {}, matchMedia: () => ({ matches: false }) },
    document: { dispatchEvent: event => events.push(event) },
    CustomEvent
  }
  pageMotion(context)(body, pagination, 2)
  assert.equal(classes.contains('toybox-page-leaving'), false)
  assert.equal(attributes['aria-busy'], 'false')
  assert.equal(events[0].type, 'toybox:page-arrived')
  assert.equal(events[0].detail.current, 2)
  assert.equal(events[0].detail.total, 13)
})

// A home page mid-flip: `track` answers getComputedStyle with the given animation and transitions.
function flipPage({ animation = '0.24s', transition = '0.16s, 0.24s', property = 'opacity, transform', leaving = false, fetch, homepage = true } = {}) {
  const timers = []
  const assigned = []
  const dated = []
  const track = {}
  const classes = classList(leaving ? ['toybox-page-leaving'] : [])
  const link = { href: 'https://example.test/page/3/', tagName: 'A', classList: classList(['toybox-page-step', 'next']), dataset: { toyboxPage: '3' }, listeners: {}, addEventListener (type, fn) { this.listeners[type] = fn } }
  const imported = { querySelector: () => null }
  const recentPosts = { isConnected: true, setAttribute () {}, querySelector: selector => selector === '.toybox-card-track' ? track : null, replaceWith (node) { this.replacedWith = node } }
  const body = { dataset: leaving ? { toyboxPageDirection: 'previous' } : {}, classList: classes, querySelector: () => recentPosts }
  const pagination = {
    dataset: { totalPages: '3' },
    classList: classList(),
    attributes: {},
    setAttribute (key, value) { this.attributes[key] = value },
    querySelector: () => null,
    querySelectorAll: selector => selector === 'a[data-toybox-page]' ? [link] : []
  }
  const window = {
    fetch,
    setTimeout: (fn, delay) => timers.push({ fn, delay }),
    requestAnimationFrame () {},
    scrollTo () {},
    scrollY: 0,
    getComputedStyle: el => el === track ? { animationDuration: animation, animationDelay: '0s', transitionProperty: property, transitionDuration: transition, transitionDelay: '0s' } : {},
    clearTimeout: id => { timers[id - 1].cancelled = true },
    GLOBAL_CONFIG: { relativeDate: { homepage } }
  }
  const context = {
    TOYBOX_PAGE_MOTION_KEY: 'direction',
    btf: { relativeDate: root => dated.push(root) },
    toyboxHistoryBound: true,
    toyboxCarouselCleanup: null,
    sessionStorage: storage(),
    location: { href: 'https://example.test/page/2/', origin: 'https://example.test', assign: url => assigned.push(url) },
    history: { pushState () {} },
    URL,
    DOMParser: class { parseFromString () { return { title: 'Page 3', querySelector: () => ({}) } } },
    enhancePixelUi () {},
    window,
    document: { dispatchEvent () {}, importNode: () => imported },
    CustomEvent
  }
  pageMotion(context)(body, pagination, 2)
  const click = () => link.listeners.click({ button: 0, preventDefault () {}, stopPropagation () {} })
  return { timers, assigned, dated, classes, body, link, pagination, recentPosts, imported, click }
}

test('a page arrives from the side the last one left towards and settles when its animation ends', () => {
  for (const [animation, delay] of [['0.24s', 240], ['400ms', 400], ['0s', 0]]) {
    const page = flipPage({ animation, leaving: true })
    assert.ok(page.classes.contains('toybox-page-entering'))
    assert.equal(page.body.dataset.toyboxPageDirection, 'previous')
    assert.deepEqual(page.timers.map(timer => timer.delay), [delay], animation)
    page.timers[0].fn()
    assert.equal(page.classes.contains('toybox-page-entering'), false)
    assert.equal('toyboxPageDirection' in page.body.dataset, false)
    assert.equal(page.pagination.classList.names.size, 0)
  }
  const css = read('source/css/home-toybox.css')
  assert.match(css, /\.toybox-page-entering \.toybox-card-track \{ animation: rack-arrive-next var\(--motion-base\) var\(--ease-out\) both; \}/)
  assert.match(css, /\[data-toybox-page-direction='previous'\] \.toybox-card-track \{ animation-name: rack-arrive-previous; \}/)
  assert.match(css, /@keyframes rack-arrive-next \{ from \{ opacity: 0; transform: translateX\(16px\); \} \}/)
  assert.match(css, /@keyframes rack-arrive-previous \{ from \{ opacity: 0; transform: translateX\(-16px\); \} \}/)
})

test('starting another flip cancels the previous rack arrival cleanup', () => {
  const page = flipPage({ leaving: true })
  page.click()
  assert.ok(page.timers[0].cancelled)
  assert.equal(page.body.dataset.toyboxPageDirection, 'next')
})

test('the next page loads as soon as the old rack has faded out, without waiting for its slide', () => {
  const page = flipPage({ transition: '0.16s, 0.24s' })
  page.click()
  assert.ok(page.classes.contains('toybox-page-leaving'))
  assert.equal(page.body.dataset.toyboxPageDirection, 'next')
  assert.equal(page.pagination.attributes['aria-busy'], 'true')
  assert.deepEqual(page.timers.map(timer => timer.delay), [160])
  assert.equal('toyboxMotionDirection' in page.pagination.dataset, false)
  assert.equal(page.link.classList.contains('is-toybox-activating'), false)
  page.timers[0].fn()
  assert.deepEqual(page.assigned, ['https://example.test/page/3/'])
  // Whatever order a skin lists them in; `all` or a rack without its own fade waits for every transition.
  for (const [property, transition, delay] of [
    ['transform, opacity', '0.24s, 0.16s', 160],
    ['opacity, transform', '320ms', 320],
    ['transform, all', '0.16s, 0.24s', 240],
    ['transform, box-shadow', '0.16s, 0.24s', 240],
    ['opacity, transform', '0.01ms, 0.01ms', 0.01]
  ]) {
    const other = flipPage({ property, transition })
    other.click()
    assert.deepEqual(other.timers.map(timer => timer.delay), [delay], property + ' / ' + transition)
  }
  const css = read('source/css/home-toybox.css')
  assert.match(css, /\.toybox-page-leaving \.toybox-card-track \{ opacity: 0; transform: translateX\(-16px\); transition: opacity var\(--motion-fast\) var\(--ease-in\), transform var\(--motion-base\) var\(--ease-in\);/)
})

test('AJAX pagination converts the new cards\' relative dates once they are in', async () => {
  for (const homepage of [true, false]) {
    const page = flipPage({ homepage, fetch: () => Promise.resolve({ ok: true, text: () => Promise.resolve('<main></main>') }) })
    page.click()
    page.timers[0].fn()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(page.recentPosts.replacedWith, page.imported)
    assert.deepEqual(page.dated, homepage ? [page.imported] : [])
    assert.deepEqual(page.assigned, [])
  }
})

test('fallback artwork stays consistent across views and leaves explicit covers alone', () => {
  const { helpers: { toybox_cover: helper }, filters: { before_generate: reset } } = loadHexo('scripts/helpers/cartridge-cover.js')
  const posts = ['a', 'b', 'c'].map(path => ({ path, cover: 'old', toybox_cover_source: 'fallback' }))
  const context = { theme: { cover: { default_cover: ['red.jpg', 'blue.jpg', 'green.jpg'] } }, site: { posts: { sort: () => posts } } }
  assert.deepEqual(posts.map(post => helper.call(context, post)), ['red.jpg', 'blue.jpg', 'green.jpg'])
  assert.equal(helper.call(context, posts[1]), 'blue.jpg')
  assert.equal(helper.call(context, { path: 'b', cover: 'custom.jpg', toybox_cover_source: 'explicit' }), 'custom.jpg')
  assert.equal(helper.call(context, { path: 'a', cover: false, toybox_cover_source: 'disabled' }), false)
  reset()
  assert.equal(helper.call(context, posts[2]), 'green.jpg')
})

test('demo isolation excludes generated copies but not real theme layouts', () => {
  const { hexo } = loadHexo('scripts/events/demo-isolation.js', { theme_dir: '/site/themes/toybox/', theme: { ignore: [], options: { ignored: [] } } })
  const pattern = hexo.theme.options.ignored[0]
  assert.equal(pattern.test('/site/themes/toybox/demo/themes/toybox/layout/index.pug'), true)
  assert.equal(pattern.test('/site/themes/toybox/layout/index.pug'), false)
})

test('sidebar toggles even when browser storage is unavailable', () => {
  let hidden = false
  let pressed
  const ctx = {
    document: { documentElement: { classList: { contains: () => hidden, toggle: () => { hidden = !hidden } } } },
    window: { localStorage: { setItem: () => { throw new Error('Storage blocked') } } }
  }
  const actions = evaluate('', ctx, '({' + section('source/js/main.js', '    hideAsideBtn: button => {', '    runMobileToc:') + '})')
  const button = { setAttribute: (_, value) => { pressed = value } }
  actions.hideAsideBtn(button)
  assert.equal(hidden, true)
  assert.equal(pressed, 'true')
  actions.hideAsideBtn(button)
  assert.equal(hidden, false)
  assert.equal(pressed, 'false')
})

function motionToggle(localStorage) {
  const states = []
  const events = []
  let click
  const button = { dataset: {}, addEventListener: (_, handler) => { click = handler } }
  const context = {
    ANIMATION_KEY: 'pixelAnim',
    animationPreference: null,
    syncAnimButtonState: (_, off) => states.push(off),
    document: { getElementById: () => button },
    window: { localStorage, dispatchEvent: event => events.push(event.detail.enabled) },
    CustomEvent
  }
  evaluate(section(ANIM, '  function readAnimationOff()', '  // 把路径归一化'), context, 'syncBtn')()
  return { states, events, click: () => click() }
}

test('the motion toggle keeps working when browser storage is blocked', () => {
  const blocked = () => { throw new Error('Storage blocked') }
  for (const local of [storage({}, true), { getItem: () => null, setItem: blocked }]) {
    const toggle = motionToggle(local)
    toggle.click()
    toggle.click()
    toggle.click()
    assert.deepEqual(toggle.states, [false, true, false, true])
    assert.deepEqual(toggle.events, [false, true, false])
  }

  const local = storage({ pixelAnim: 'off' })
  const toggle = motionToggle(local)
  toggle.click()
  assert.deepEqual(toggle.states, [true, false])
  assert.equal(local.values.get('pixelAnim'), 'on')
})
