'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { CustomEvent, classList, compile, evaluate, eventTarget, loadHexo, read, section, settingsRuntime, storage } = require('./helpers')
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
// `abortable` gives the window an AbortController, which older engines go without.
function flipPage({ animation = '0.24s', transition = '0.16s, 0.24s', property = 'opacity, transform', leaving = false, fetch, homepage = true, abortable = false } = {}) {
  const timers = []
  const assigned = []
  const pushed = []
  const dated = []
  const track = {}
  const classes = classList(leaving ? ['toybox-page-leaving'] : [])
  const link = { href: 'https://example.test/page/3/', tagName: 'A', classList: classList(['toybox-page-step', 'next']), dataset: { toyboxPage: '3' }, listeners: {}, addEventListener (type, fn) { this.listeners[type] = fn } }
  // The page picker, showing the current page (2 of 3).
  const select = eventTarget({ tagName: 'SELECT', disabled: false, selectedIndex: 1, options: [1, 2, 3].map(number => ({ value: 'https://example.test/' + (number > 1 ? 'page/' + number + '/' : ''), dataset: { page: String(number) } })) })
  const imported = { querySelector: () => null }
  const recentPosts = { isConnected: true, attributes: {}, setAttribute (key, value) { this.attributes[key] = value }, querySelector: selector => selector === '.toybox-card-track' ? track : null, replaceWith (node) { this.replacedWith = node } }
  const body = { dataset: leaving ? { toyboxPageDirection: 'previous' } : {}, classList: classes, querySelector: () => recentPosts }
  const pagination = {
    dataset: { totalPages: '3' },
    classList: classList(),
    attributes: {},
    setAttribute (key, value) { this.attributes[key] = value },
    querySelector: selector => selector === '#toybox-page-select' ? select : null,
    querySelectorAll: selector => selector === 'a[data-toybox-page]' ? [link] : []
  }
  const window = eventTarget({
    fetch,
    AbortController: abortable ? AbortController : undefined,
    setTimeout: (fn, delay) => timers.push({ fn, delay }),
    requestAnimationFrame () {},
    scrollTo () {},
    scrollY: 0,
    getComputedStyle: el => el === track ? { animationDuration: animation, animationDelay: '0s', transitionProperty: property, transitionDuration: transition, transitionDelay: '0s' } : {},
    clearTimeout: id => { timers[id - 1].cancelled = true },
    GLOBAL_CONFIG: { relativeDate: { homepage } }
  })
  const context = {
    TOYBOX_PAGE_MOTION_KEY: 'direction',
    btf: { relativeDate: root => dated.push(root) },
    toyboxHistoryBound: true,
    toyboxCarouselCleanup: null,
    sessionStorage: storage(),
    location: { href: 'https://example.test/page/2/', origin: 'https://example.test', assign: url => assigned.push(url) },
    history: { pushState: (state, title, url) => pushed.push(url) },
    URL,
    DOMParser: class { parseFromString () { return { title: 'Page 3', querySelector: () => ({}) } } },
    enhancePixelUi () {},
    window,
    document: { dispatchEvent () {}, importNode: () => imported },
    CustomEvent
  }
  pageMotion(context)(body, pagination, 2)
  const click = () => link.listeners.click({ button: 0, preventDefault () {}, stopPropagation () {} })
  // Listeners the flip still has on the window for leaving the page.
  const pagehide = () => (window.events.get('pagehide') || []).length
  return { timers, assigned, pushed, dated, classes, body, link, select, pagination, recentPosts, imported, window, click, pagehide }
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

const fetchPage = async () => ({ ok: true, text: async () => '<main></main>' })
const flushRequests = () => new Promise(resolve => setImmediate(resolve))

test('a new rack replaces an interrupted arrival without waiting on a nonexistent fade', async () => {
  const page = flipPage({ leaving: true, fetch: fetchPage })
  page.click()
  assert.ok(page.classes.contains('toybox-page-entering'), 'the old arrival can finish while loading')
  await flushRequests()
  assert.ok(page.timers[0].cancelled)
  assert.equal(page.timers.length, 1, 'no exit timeout')
  assert.equal(page.recentPosts.replacedWith, page.imported)
  assert.deepEqual(page.pushed, ['/page/3/'])
  assert.equal(page.body.dataset.toyboxPageDirection, 'next')
  // A finished flip stops watching for the page being left.
  assert.equal(page.pagehide(), 0)
  page.window.emit('pagehide', { persisted: true })
  assert.equal(page.body.dataset.toyboxPageDirection, 'next')
})

// A request held until the test answers it. Like fetch, it fails once its signal is aborted.
function heldRequest() {
  const request = { calls: 0 }
  request.fetch = (url, init) => new Promise((resolve, reject) => {
    request.calls++
    request.respond = resolve
    request.signal = init.signal
    if (init.signal) init.signal.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')))
  })
  return request
}

test('leaving while the next page loads drops the flip, so Back restores the page as it was left', async () => {
  // The rack stays usable while the next page loads: the visitor opens a cartridge, the browser keeps this
  // page in its back/forward cache, and Back brings it back with the flip still pending.
  for (const abortable of [true, false]) {
    const request = heldRequest()
    const page = flipPage({ abortable, fetch: request.fetch })
    page.select.selectedIndex = 2
    page.select.emit('change')
    assert.equal(page.select.disabled, true)
    assert.equal(page.recentPosts.attributes['aria-busy'], 'true')
    page.window.emit('pagehide', { persisted: true })
    assert.equal(request.signal ? request.signal.aborted : 'no signal', abortable ? true : 'no signal')
    // The pager is back to the page on screen, ready for another flip.
    assert.equal(page.select.disabled, false)
    assert.equal(page.select.selectedIndex, 1)
    assert.equal(page.pagination.attributes['aria-busy'], 'false')
    assert.equal(page.recentPosts.attributes['aria-busy'], 'false')
    assert.equal(page.pagehide(), 0)
    // Without an abort, the response still arrives after Back, and must change nothing.
    request.respond(await fetchPage())
    await flushRequests()
    assert.equal(page.timers.length, 0, 'no fade starts')
    assert.equal(page.classes.contains('toybox-page-leaving'), false)
    assert.equal(page.recentPosts.replacedWith, undefined)
    assert.deepEqual(page.pushed, [])
    assert.deepEqual(page.assigned, [], 'nor does the failed request open the page in full')

    page.click()
    assert.equal(request.calls, 2)
    request.respond(await fetchPage())
    await flushRequests()
    page.timers[0].fn()
    await flushRequests()
    assert.equal(page.recentPosts.replacedWith, page.imported)
    assert.deepEqual(page.pushed, ['/page/3/'])
  }

  // Left during the fade: the old rack comes back, and the fade's end swaps nothing in.
  const request = heldRequest()
  const fading = flipPage({ abortable: true, fetch: request.fetch })
  fading.click()
  request.respond(await fetchPage())
  await flushRequests()
  assert.ok(fading.classes.contains('toybox-page-leaving'))
  assert.deepEqual(fading.timers.map(timer => timer.delay), [160])
  fading.window.emit('pagehide', { persisted: true })
  assert.equal(fading.classes.contains('toybox-page-leaving'), false)
  assert.equal('toyboxPageDirection' in fading.body.dataset, false)
  fading.timers[0].fn()
  await flushRequests()
  assert.equal(fading.recentPosts.replacedWith, undefined)
  assert.deepEqual(fading.pushed, [])
  assert.deepEqual(fading.assigned, [])

  // Left while this page was still arriving: it comes back settled.
  const arriving = flipPage({ abortable: true, leaving: true, fetch: heldRequest().fetch })
  arriving.click()
  arriving.window.emit('pagehide', { persisted: true })
  assert.ok(arriving.timers[0].cancelled)
  assert.equal(arriving.classes.contains('toybox-page-entering'), false)
  assert.equal('toyboxPageDirection' in arriving.body.dataset, false)
})

test('pagination keeps the old rack visible until its replacement is ready, then waits only for its fade', async () => {
  let respond
  let requests = 0
  const page = flipPage({ fetch: () => { requests++; return new Promise(resolve => { respond = resolve }) } })
  page.click()
  page.click()
  assert.equal(requests, 1)
  assert.equal(page.pagination.attributes['aria-busy'], 'true')
  assert.equal(page.classes.contains('toybox-page-leaving'), false)
  assert.equal(page.timers.length, 0)
  respond(await fetchPage())
  await flushRequests()
  assert.ok(page.classes.contains('toybox-page-leaving'))
  assert.equal(page.body.dataset.toyboxPageDirection, 'next')
  assert.equal(page.pagination.attributes['aria-busy'], 'true')
  assert.deepEqual(page.timers.map(timer => timer.delay), [160])
  assert.equal('toyboxMotionDirection' in page.pagination.dataset, false)
  assert.equal(page.link.classList.contains('is-toybox-activating'), false)
  page.timers[0].fn()
  await flushRequests()
  assert.equal(page.recentPosts.replacedWith, page.imported)
  // Whatever order a skin lists them in; `all` or a rack without its own fade waits for every transition.
  for (const [property, transition, delay] of [
    ['transform, opacity', '0.24s, 0.16s', 160],
    ['opacity, transform', '320ms', 320],
    ['transform, all', '0.16s, 0.24s', 240],
    ['transform, box-shadow', '0.16s, 0.24s', 240],
    ['opacity, transform', '0.01ms, 0.01ms', 0.01]
  ]) {
    const other = flipPage({ property, transition, fetch: fetchPage })
    other.click()
    await flushRequests()
    assert.deepEqual(other.timers.map(timer => timer.delay), [delay], property + ' / ' + transition)
  }
  const css = read('source/css/home-toybox.css')
  assert.match(css, /\.toybox-page-leaving \.toybox-card-track \{ opacity: 0; transform: translateX\(-16px\); transition: opacity var\(--motion-fast\) var\(--ease-in\), transform var\(--motion-base\) var\(--ease-in\);/)
})

test('failed or unavailable AJAX navigates with the current rack visible and its controls unlocked', async () => {
  for (const fetch of [undefined, async () => { throw new Error('offline') }, async () => ({ ok: false })]) {
    for (const abortable of [true, false]) {
      const page = flipPage({ fetch, abortable })
      page.click()
      await flushRequests()
      assert.deepEqual(page.assigned, ['https://example.test/page/3/'])
      assert.equal(page.classes.contains('toybox-page-leaving'), false)
      assert.equal(page.pagination.attributes['aria-busy'], 'false')
      assert.equal(page.select.disabled, false)
      assert.equal(page.timers.length, 0)
      // Leaving for the full page does not count as dropping the flip.
      assert.equal(page.pagehide(), 0)
    }
  }
})

test('AJAX pagination relabels the new cards\' date tooltips, and converts relative dates, once they are in', async () => {
  // Whatever the home date format: the tooltips follow the picked language, and btf.relativeDate
  // itself converts the text only where home dates are relative.
  for (const homepage of [true, false]) {
    const page = flipPage({ homepage, fetch: fetchPage })
    page.click()
    await flushRequests()
    page.timers[0].fn()
    await flushRequests()
    assert.equal(page.recentPosts.replacedWith, page.imported)
    assert.deepEqual(page.dated, [page.imported])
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
    window: { localStorage: { setItem: () => { throw new Error('Storage blocked') } } },
    btf: { preserveReadingPosition: change => change() }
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

function motionToggle(localStorage, reducedMotion) {
  const states = []
  const titles = []
  const events = []
  let click
  const button = { dataset: {}, addEventListener: (_, handler) => { click = handler } }
  const media = eventTarget({ matches: Boolean(reducedMotion) })
  const window = eventTarget({ localStorage, dispatchEvent: event => events.push(event.detail.enabled) })
  if (reducedMotion !== undefined) window.matchMedia = () => media
  const context = {
    ANIMATION_KEY: 'pixelAnim',
    animationPreference: null,
    syncAnimButtonState: (_, off, reduced) => { states.push(off); titles.push(reduced) },
    document: { getElementById: () => button },
    window,
    CustomEvent
  }
  evaluate(section(ANIM, '  function storedAnimationPreference()', '  // 把路径归一化'), context, 'syncBtn')()
  return { states, titles, events, media, window, click: () => click() }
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

test('without a stored choice the motion toggle follows the system setting', () => {
  // Reduced motion and nothing stored: the button shows what the sprites do (off),
  // and one click turns motion on.
  const local = storage()
  const toggle = motionToggle(local, true)
  assert.deepEqual(toggle.states, [true])
  toggle.click()
  assert.equal(local.values.get('pixelAnim'), 'on')
  assert.deepEqual(toggle.states, [true, false])
  assert.deepEqual(toggle.events, [true])
  assert.deepEqual(toggle.titles, [true, true])

  // The system setting changes live while nothing is stored, but never overrides a choice.
  const live = motionToggle(storage(), true)
  live.media.matches = false
  live.media.emit('change')
  assert.deepEqual(live.states, [true, false])
  assert.deepEqual(live.titles, [true, false])
  const chosen = motionToggle(storage({ pixelAnim: 'on' }), true)
  chosen.media.emit('change')
  assert.deepEqual(chosen.states, [false, false])

  // A choice made in another tab refreshes the button.
  const shared = storage()
  const other = motionToggle(shared, false)
  shared.setItem('pixelAnim', 'off')
  other.window.emit('storage', { key: 'pixelAnim' })
  other.window.emit('storage', { key: 'toybox-locale' })
  assert.deepEqual(other.states, [false, true])
})

test('the motion and A/B toggles are named by their visible labels, which agree with aria-pressed', () => {
  // Rendered without aria-label, so the visible label is the accessible name (WCAG 2.5.3).
  const html = compile('layout/includes/rightside.pug')({ theme: { readmode: true, aside: { enable: true, button: true }, toybox: { settings: { enable: true } } }, showToc: false, page: {}, is_home: () => true, is_post: () => false, _p: key => key })
  for (const id of ['pixel-anim-btn', 'toybox-gamepad-keys-btn']) {
    const [button, contents] = html.match(new RegExp(`<button id="${id}"[^>]*>([\\s\\S]*?)</button>`)) || []
    assert.ok(button, id)
    assert.doesNotMatch(button, /aria-label=/, id)
    assert.match(button, /aria-pressed="true"/, id)
    assert.match(contents, /<span class="toybox-action-label"[^>]*>[^<]+<\/span>/, id)
  }

  // The runtime binds no name over the label in any language or state; the tooltip explains a reduced system setting.
  const runtime = settingsRuntime()
  const element = () => ({ dataset: {}, attributes: {}, textContent: '', classList: classList(), getAttribute (key) { return key in this.attributes ? this.attributes[key] : null }, setAttribute (key, value) { this.attributes[key] = String(value) } })
  const label = element()
  const motion = Object.assign(element(), { querySelector: selector => selector === '.toybox-action-label' ? label : null })
  const sync = evaluate(section(ANIM, '  function bindToyboxText', '  // Milliseconds until el') + section(ANIM, '  function syncAnimButtonState', '  // Built on first open'), { window: { ToyboxSettings: runtime.settings } }, 'syncAnimButtonState')
  const names = { 'zh-CN': ['动效开启', '动效已关闭'], en: ['Motion On', 'Motion Off'] }
  for (const locale of Object.keys(names)) {
    runtime.settings.applyLocale(locale, false)
    for (const off of [false, true]) {
      for (const reduced of [false, true]) {
        sync(motion, off, reduced)
        assert.equal(motion.getAttribute('aria-label'), null)
        assert.equal(label.textContent, names[locale][off ? 1 : 0])
        assert.equal(motion.getAttribute('aria-pressed'), String(!off))
        assert.equal(motion.getAttribute('title'), runtime.settings.t('rightside.motion' + (off ? 'Off' : 'On') + (reduced ? 'Reduced' : '')))
      }
    }
  }

  // The A/B switch only relabels its visible text.
  const keys = shortcuts()
  keys.context.syncGamepadKeysBtn()
  keys.toggle.clicks[0]()
  assert.equal(keys.toggle.key, undefined)
  assert.equal(keys.toggle.attributes['aria-label'], undefined)
  assert.equal(keys.toggle.label.key, 'rightside.gamepadKeysOff')
})

test('the sprite lab names what holds its preview still', () => {
  const blocker = (stored, reducedMotion) => evaluate(section(ANIM, '  function storedAnimationPreference()', '  function writeAnimationPreference('), {
    ANIMATION_KEY: 'pixelAnim',
    animationPreference: null,
    window: { localStorage: storage(stored), matchMedia: () => ({ matches: reducedMotion }) }
  }, 'motionBlockerKey()')
  assert.equal(blocker({ pixelAnim: 'off' }, false), 'sprite.motionOff')
  assert.equal(blocker({ pixelAnim: 'off' }, true), 'sprite.motionOff')
  assert.equal(blocker({}, true), 'sprite.motionReduced')
  // Motion switched on still leaves the preview still under the system setting, so the note stays.
  assert.equal(blocker({ pixelAnim: 'on' }, true), 'sprite.motionReduced')
  assert.equal(blocker({ pixelAnim: 'on' }, false), '')
  assert.equal(blocker({}, false), '')

  // That is because every rule that moves the preview applies only without system reduced motion.
  const css = read('source/css/sprite-lab.css')
  const moving = css.split('.pixel-sprite-test-preview.is-moving ').length - 1
  const gated = css.match(/@media \(prefers-reduced-motion: no-preference\)[^{]*\{\n {2}\.pixel-sprite-test-preview\.is-moving /g) || []
  assert.ok(moving > 0)
  assert.equal(gated.length, moving)
})

function activeNav(pathname, root, links, bodyClasses) {
  const anchors = links.map(href => {
    const attributes = {}
    return {
      href,
      attributes,
      classList: classList(),
      getAttribute: name => name === 'href' ? href : attributes[name],
      setAttribute: (name, value) => { attributes[name] = String(value) },
      removeAttribute: name => { delete attributes[name] }
    }
  })
  const context = {
    URL,
    location: { pathname, origin: 'https://example.com' },
    window: { GLOBAL_CONFIG: { root } },
    document: { body: { classList: classList(bodyClasses) }, querySelectorAll: () => anchors }
  }
  const code = [
    section(ANIM, '  function rootPath(path) {', '  // toybox-settings.js loads first'),
    section(ANIM, '  function internalPathForLink(link) {', '  function isClearedPath('),
    section(ANIM, '  // 把路径归一化', '  function enhancePixelUi()')
  ].join('\n')
  evaluate(code, context, 'markActiveNav()')
  return anchors.filter(anchor => anchor.classList.contains('pixel-active')).map(anchor => anchor.href)
}

test('the navigation marks only the current section under a project root', () => {
  const menu = ['/blog/', '/blog/archives/', '/blog/about/', 'https://elsewhere.example/blog/about/']
  assert.deepEqual(activeNav('/blog/', '/blog/', menu, ['toybox-home']), ['/blog/'])
  assert.deepEqual(activeNav('/blog/index.html', '/blog/', menu, ['toybox-home']), ['/blog/'])
  // A custom pagination_dir is still the home page through the class is_home() sets.
  assert.deepEqual(activeNav('/blog/p/2/', '/blog/', menu, ['toybox-home']), ['/blog/'])
  assert.deepEqual(activeNav('/blog/archives/2026/', '/blog/', menu, ['toybox-collection']), ['/blog/archives/'])
  assert.deepEqual(activeNav('/blog/about/', '/blog/', menu, ['toybox-page']), ['/blog/about/'])
  assert.deepEqual(activeNav('/blog/2026/12/08/hello/', '/blog/', menu, ['toybox-post']), [])

  // The same rules hold at the domain root.
  const rootMenu = ['/', '/archives/', '/about/']
  assert.deepEqual(activeNav('/page/2/', '/', rootMenu, ['toybox-home']), ['/'])
  assert.deepEqual(activeNav('/archives/page/2/', '/', rootMenu, ['toybox-collection']), ['/archives/'])
  assert.deepEqual(activeNav('/about/', '/', rootMenu, ['toybox-page']), ['/about/'])
  assert.deepEqual(activeNav('/2026/12/08/hello/', '/', rootMenu, ['toybox-post']), [])
})

// The page-wide shortcut code: the overlay guard, the carousel, the A/B toggle and the B handler.
// `settings: false` renders no preferences panel, so the page has no A/B switch.
function shortcuts({ referrer = '', historyLength = 2, classes = [], stored = {}, panels = [], local, settings = true } = {}) {
  const calls = { back: 0, exit: 0, open: 0, lookups: [] }
  const keydown = []
  const storageListeners = []
  const toggle = { dataset: {}, attributes: {}, label: {}, clicks: [] }
  Object.assign(toggle, {
    setAttribute: (key, value) => { toggle.attributes[key] = value },
    querySelector: () => toggle.label,
    addEventListener: (type, fn) => { if (type === 'click') toggle.clicks.push(fn) }
  })
  const location = { origin: 'https://example.com', href: 'https://example.com/posts/a/' }
  const context = {
    URL,
    GAMEPAD_KEYS_KEY: 'toybox-gamepad-keys',
    ANIMATION_KEY: 'pixelAnim',
    gamepadKeysPreference: null,
    toyboxCarouselCleanup: null,
    setCartridgeCardMode: () => {},
    bindCartridgeLabels: () => {},
    // The carousel times its settle from the motion tokens; these tests only follow keys.
    motionTime: () => 0,
    readAnimationOff: () => false,
    systemReducesMotion: () => false,
    bindToyboxText: (el, key) => { if (el) el.key = key },
    getComputedStyle: () => ({ visibility: 'visible' }),
    window: {
      localStorage: local || storage(stored),
      location,
      history: { length: historyLength, back: () => { calls.back += 1 } },
      matchMedia: () => ({ matches: true }),
      addEventListener: (type, fn) => { if (type === 'storage') storageListeners.push(fn) },
      removeEventListener() {},
      requestAnimationFrame() {},
      setTimeout() {},
      clearTimeout() {}
    },
    document: {
      referrer,
      body: { classList: classList(classes) },
      getElementById: id => settings && id === 'toybox-gamepad-keys-btn' ? toggle : null,
      querySelector: selector => selector === '.exit-readmode' ? { click: () => { calls.exit += 1 } } : null,
      querySelectorAll: selector => { calls.lookups.push(selector); return panels },
      addEventListener: (type, fn) => { if (type === 'keydown') keydown.push(fn) },
      removeEventListener() {}
    }
  }
  const code = section(ANIM, '  function toyboxShortcutsBlocked', '  function setupToyboxPageMotion')
  evaluate(code, context, 'undefined')
  const press = (key, extra = {}) => {
    const event = { key, defaultPrevented: false, target: null, preventDefault() { this.defaultPrevented = true }, ...extra }
    keydown.forEach(fn => fn(event))
    return event
  }
  // Two cartridges whose Ⓐ links count clicks.
  const rack = () => {
    const card = () => ({
      classList: classList(),
      style: { setProperty() {} },
      querySelector: selector => selector.includes('.toybox-open-button') ? { click: () => { calls.open += 1 } } : { textContent: 'Post' }
    })
    const deck = { isConnected: true, querySelector: () => null, querySelectorAll: () => [] }
    context.setupToyboxCarousel({ classList: classList() }, deck, { addEventListener() {} }, { children: [] }, [card(), card()])
  }
  return { calls, context, location, press, rack, storageListeners, toggle }
}

test('B goes back only to a page on this site and never jumps to the site root', () => {
  const sameSite = 'https://example.com/archives/'
  const lone = shortcuts()
  const event = lone.press('b')
  assert.equal(lone.calls.back, 0)
  assert.equal(lone.location.href, 'https://example.com/posts/a/')
  assert.equal(event.defaultPrevented, false)

  assert.equal(shortcuts({ referrer: 'https://elsewhere.example/' }).press('b').defaultPrevented, false)
  assert.equal(shortcuts({ referrer: sameSite, historyLength: 1 }).press('b').defaultPrevented, false)

  const back = shortcuts({ referrer: sameSite })
  assert.equal(back.press('B').defaultPrevented, true)
  assert.equal(back.calls.back, 1)
  back.press('b', { repeat: true })
  assert.equal(back.calls.back, 1)

  const reading = shortcuts({ referrer: sameSite, classes: ['read-mode'] })
  reading.press('b')
  assert.equal(reading.calls.exit, 1)
  assert.equal(reading.calls.back, 0)

  const home = shortcuts({ referrer: sameSite, classes: ['toybox-home'] })
  home.press('b')
  assert.equal(home.calls.back, 0)
})

test('A and B stay quiet when turned off, inside the mobile contents and for other keys', () => {
  const sameSite = 'https://example.com/archives/'
  const off = shortcuts({ referrer: sameSite, stored: { 'toybox-gamepad-keys': 'off' } })
  off.press('b')
  off.rack()
  off.press('a')
  assert.equal(off.calls.back, 0)
  assert.equal(off.calls.open, 0)
  // The arrows are not character keys, so the rack keeps them.
  assert.equal(off.press('ArrowRight').defaultPrevented, true)

  const on = shortcuts()
  on.rack()
  on.press('a')
  assert.equal(on.calls.open, 1)

  // An open mobile table of contents counts as an overlay.
  const panel = { hidden: false, getAttribute: () => null, getClientRects: () => [{}] }
  const toc = shortcuts({ referrer: sameSite, panels: [panel] })
  toc.press('b')
  assert.equal(toc.calls.back, 0)
  assert.match(toc.calls.lookups[0], /#card-toc\.is-open/)

  // Other keys never reach the overlay check, which reads layout.
  const typing = shortcuts({ referrer: sameSite })
  typing.rack()
  for (const key of ['x', 'Enter', ' ', 'Tab']) typing.press(key)
  assert.deepEqual(typing.calls.lookups, [])
})

test('A and B stay off where the page has no switch for them', () => {
  // `toybox.settings.enable: false` drops the preferences panel and the switch in it.
  const sameSite = 'https://example.com/archives/'
  const bare = shortcuts({ referrer: sameSite, settings: false })
  assert.equal(bare.press('b').defaultPrevented, false)
  bare.rack()
  assert.equal(bare.press('a').defaultPrevented, false)
  assert.equal(bare.calls.back, 0)
  assert.equal(bare.calls.open, 0)
  assert.equal(bare.press('ArrowRight').defaultPrevented, true)

  const reading = shortcuts({ referrer: sameSite, classes: ['read-mode'], settings: false })
  reading.press('b')
  assert.equal(reading.calls.exit, 0)

  // A choice stored before the panel was turned off does not bring them back.
  const stale = shortcuts({ referrer: sameSite, stored: { 'toybox-gamepad-keys': 'on' }, settings: false })
  stale.press('b')
  assert.equal(stale.calls.back, 0)
})

test('the A/B toggle remembers its choice, across tabs and without storage', () => {
  const local = storage()
  const page = shortcuts({ local })
  page.context.syncGamepadKeysBtn()
  assert.equal(page.toggle.attributes['aria-pressed'], 'true')
  assert.equal(page.toggle.label.key, 'rightside.gamepadKeysOn')

  page.toggle.clicks[0]()
  assert.equal(local.values.get('toybox-gamepad-keys'), 'off')
  assert.equal(page.toggle.attributes['aria-pressed'], 'false')
  assert.equal(page.toggle.label.key, 'rightside.gamepadKeysOff')

  // A second sync (AJAX pagination) binds no second click handler.
  page.context.syncGamepadKeysBtn()
  assert.equal(page.toggle.clicks.length, 1)

  // Another tab turns the keys back on.
  local.setItem('toybox-gamepad-keys', 'on')
  page.storageListeners.forEach(fn => fn({ key: 'toybox-gamepad-keys' }))
  assert.equal(page.toggle.attributes['aria-pressed'], 'true')

  // Blocked storage keeps the choice in memory for this page.
  const blocked = shortcuts({ local: storage({}, true), referrer: 'https://example.com/archives/' })
  blocked.context.syncGamepadKeysBtn()
  blocked.toggle.clicks[0]()
  assert.equal(blocked.toggle.attributes['aria-pressed'], 'false')
  blocked.press('b')
  assert.equal(blocked.calls.back, 0)
})
