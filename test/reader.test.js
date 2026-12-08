'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { classList, clock, compile, evaluate, read, section } = require('./helpers')
const renderReader = compile('layout/includes/post/reader.pug')
const main = read('source/js/main.js')

function reader(showToc, readmode = true) {
  return renderReader({ showToc, theme: { readmode, toc: { number: true, expand: false } }, page: { content: '<h2 id="section">Section</h2><p>Body</p>' }, toybox_image_sizes: html => html, is_post: () => true, _p: key => key, toc: () => '<ol><li><a class="toc-link" href="#section">Section</a></li></ol>' })
}

test('article, contents and progress are present before JavaScript runs', () => {
  const html = reader(true)
  assert.equal((html.match(/id="article-container"/g) || []).length, 1)
  assert.equal((html.match(/id="card-toc"/g) || []).length, 1)
  assert.match(html, /class="pixel-manual-body"/)
  assert.match(html, /aria-controls="card-toc" aria-expanded="false"/)
  assert.match(html, /role="progressbar"[^>]+aria-valuenow="0"/)
  assert.match(html, /data-reader-action="focus" hidden/)
  assert.doesNotMatch(html, /pixel-article-status-chip/)
})

test('articles without contents or reading mode omit unavailable controls', () => {
  const html = reader(false, false)
  assert.match(html, /pixel-manual-body is-single-page/)
  assert.doesNotMatch(html, /id="card-toc"|data-reader-action/)
  assert.match(html, /<p>Body<\/p>/)
})

test('article headers without sleeve art are marked coverless without :has()', () => {
  const header = page => compile('layout/includes/header/post-info.pug')({
    page: { title: 'Title', categories: { data: [] }, content: '', ...page },
    theme: { post_edit: { enable: false }, post_meta: { post: { date_type: false, categories: false } }, wordcount: { enable: false }, busuanzi: { page_pv: false } },
    url_for: value => value,
    toybox_cover: page => page.cover,
    toybox_text: key => key,
    _p: key => key
  })
  assert.match(header({ cover: false }), /<div class="is-coverless" id="post-info">/)
  assert.match(header({ cover: '#46bfce' }), /<div class="is-coverless" id="post-info">/)
  const covered = header({ cover: '/img/sleeve.png', cover_type: 'img' })
  assert.match(covered, /<div id="post-info">/)
  assert.match(covered, /class="pixel-article-sleeve-art" src="\/img\/sleeve\.png"/)
  const css = read('source/css/toybox-theme.css')
  assert.doesNotMatch(css, /#post-info:not\(:has\(/)
  assert.match(css, /#post-info\.is-coverless > #post-meta \{ grid-column: 1 \/ -1; \}/)
})

test('post navigation is distinct from library pagination and honors the project root', () => {
  const html = compile('layout/includes/pagination.pug')({ is_post: () => true, theme: { post_pagination: 1 }, page: { prev: { title: 'Previous', path: 'prev/' }, next: { title: 'Next', path: 'next/' } }, url_for: value => '/project/' + value })
  assert.match(html, /data-toybox-i18n="post.previous"/)
  assert.match(html, /data-toybox-i18n="post.next"/)
  assert.match(html, /href="\/project\/next\/"/)
  assert.doesNotMatch(html, /common.nextPage|common.previousPage/)
})

test('reading progress is bounded, completes only at the end and skips unchanged meter writes', () => {
  let top = 600
  let writes = 0
  let value
  let cleared = 0
  const saves = []
  const target = {
    article: { isConnected: true, scrollHeight: 2000, getBoundingClientRect: () => ({ top }) },
    meter: { isConnected: true, style: { setProperty: () => { writes++ } }, setAttribute: (_, next) => { writes++; value = next }, dataset: {} },
    value: { set textContent(_) { writes++ } },
    path: '/post/'
  }
  const ToyboxSave = { update: detail => saves.push([detail.path, detail.progress, detail.article === target.article]) }
  const context = { readingProgressTarget: target, window: { innerHeight: 1000, ToyboxSave }, markClearedPath: () => { cleared++; return true }, applyClearedState() {} }
  const update = evaluate(section('source/js/pixel-anim-toggle.js', '  function updateReadingProgress()', '  function scheduleReadingProgress()'), context, 'updateReadingProgress')
  update()
  update()
  assert.equal(value, '0')
  assert.equal(writes, 3)
  top = -445
  update()
  update()
  assert.equal(value, '50')
  assert.equal(writes, 6)
  assert.equal(cleared, 0)
  top = -3000
  update()
  assert.equal(value, '100')
  assert.equal(cleared, 1)
  assert.deepEqual(saves.map(save => save[1]), [0, 0, 50, 50, 100])
  assert.ok(saves.every(([path, , article]) => path === '/post/' && article))
})

// The shared position correction plus the rightside actions, over a fake page whose anchor
// paragraph moves with `layout()`.
function rightsideActions(layout, extra = {}) {
  const scrolls = []
  const anchoring = []
  const frames = []
  const style = { set overflowAnchor(value) { anchoring.push(value) } }
  const anchor = { getBoundingClientRect: () => layout() }
  const body = Object.assign({ style }, extra.body)
  const context = {
    document: Object.assign({ body, getElementById: id => id === 'article-container' ? { querySelectorAll: () => [anchor] } : null }, extra.document),
    window: Object.assign({ innerHeight: 900, scrollBy: (_, offset) => scrolls.push(offset), requestAnimationFrame: fn => frames.push(fn) }, extra.window)
  }
  const actions = evaluate(read('source/js/utils.js'), context, '({' + section('source/js/main.js', '    switchReadMode:', '    runMobileToc:') + '})')
  const flush = () => frames.splice(0).forEach(fn => fn())
  return { actions, anchoring, flush, scrolls }
}

test('reading mode preserves the visible paragraph and does not create duplicate exits', () => {
  let reading = false
  let count = 0
  let exit
  const button = { dataset: {}, setAttribute() {}, focus() {}, addEventListener: (_, handler) => { exit = handler }, removeEventListener() {}, remove: () => { count-- } }
  const page = rightsideActions(() => ({ top: reading ? 200 : 560, bottom: reading ? 300 : 660 }), {
    body: { classList: { contains: () => reading, add: () => { reading = true }, remove: () => { reading = false } }, appendChild: () => { count++ } },
    document: { createElement: () => button }
  })
  page.actions.switchReadMode()
  page.actions.switchReadMode()
  assert.equal(count, 1)
  assert.equal(reading, true)
  exit()
  assert.equal(reading, false)
  assert.equal(count, 0)
  assert.deepEqual(page.scrolls, [-360, 360])
})

test('the one- and two-column switch keeps the paragraph in place without double-correcting with scroll anchoring', () => {
  let hidden = false
  const page = rightsideActions(() => ({ top: hidden ? 320 : 600, bottom: hidden ? 400 : 680 }), {
    document: { documentElement: { classList: { contains: () => hidden, toggle: () => { hidden = !hidden } } } },
    window: { localStorage: { setItem() {} } }
  })
  page.actions.hideAsideBtn()
  assert.equal(hidden, true)
  assert.deepEqual(page.scrolls, [-280])
  assert.deepEqual(page.anchoring, ['none'], 'browser anchoring is paused while the script corrects')
  page.flush()
  assert.deepEqual(page.anchoring, ['none', ''], 'and resumes on the next frame')
  // Lazy images landing above the reader are absorbed by native scroll anchoring again.
  assert.doesNotMatch(read('source/css/toybox-theme.css'), /overflow-anchor:\s*none/)
})

test('highlight tools recognize the configured Highlight.js identifier and expose keyboard buttons', () => {
  // GLOBAL_CONFIG.highlight.plugin comes from the shared highlighter resolver.
  assert.match(read('lib/highlighter.js'), /'highlightjs'/)
  assert.match(main, /plugin === 'highlightjs' \? document.querySelectorAll\('figure.highlight'\)/)
  assert.match(main, /<button type="button" class="fas fa-copy copy-button"/)
  assert.doesNotMatch(main, /highlighjs/)
})

test('contents follow the visible heading and clear the active state at the top', () => {
  const active = new Set()
  const followed = []
  const current = new Map()
  const links = ['first', 'second'].map(id => ({
    id,
    getAttribute: () => '#' + id,
    setAttribute: (name, value) => current.set(id, `${name}=${value}`),
    removeAttribute: name => name === 'aria-current' && current.delete(id),
    classList: { add: () => active.add(id), remove: () => active.delete(id) }
  }))
  const context = {
    list: [{ id: 'first', top: 500 }, { id: 'second', top: 1200 }], detectItem: '', isToc: true, isExpand: true, isAnchor: false,
    $tocLink: links, $cardToc: { querySelectorAll: () => links }, btf: { getEleTop: node => node.top },
    window: { getComputedStyle: () => ({ scrollMarginTop: '180px' }) }, setTimeout: fn => fn(), autoScrollToc: item => followed.push(item && item.id)
  }
  const find = evaluate(section('source/js/main.js', '    const findHeadPosition = function (top)', '    // main of scroll'), context, 'findHeadPosition')
  find(330)
  assert.deepEqual([...active], ['first'])
  assert.deepEqual([...current], [['first', 'aria-current=location']])
  find(1030)
  assert.deepEqual([...active], ['second'])
  assert.deepEqual([...current], [['second', 'aria-current=location']])
  find(0)
  assert.equal(active.size, 0)
  assert.equal(current.size, 0)
  assert.deepEqual(followed, ['first', 'second', null], 'back at the top, the contents box returns to its start')
})

function contentsBox({ scrollTop = 0, open = false, width = 1200, reduced = false } = {}) {
  const calls = []
  const $cardToc = {
    scrollTop,
    clientHeight: 400,
    getBoundingClientRect: () => ({ top: 200, bottom: 600 }),
    scrollTo: options => calls.push({ ...options })
  }
  const context = {
    $cardToc,
    $cardTocLayout: { classList: { contains: name => name === 'is-open' && open } },
    btf: { scrollBehavior: () => reduced ? 'auto' : 'smooth' },
    window: { innerWidth: width }
  }
  const follow = evaluate('var autoScrollToc\n' + section('source/js/main.js', '      autoScrollToc = (item', '\n    }\n\n    // find head position'), context, 'autoScrollToc')
  const entry = (top, height = 44) => ({ getBoundingClientRect: () => ({ top, bottom: top + height, height }) })
  return { calls, follow, entry, $cardToc }
}

test('contents scroll inside their own box, centring an entry that left it in either direction', () => {
  const box = contentsBox({ scrollTop: 900 })
  box.follow(box.entry(300))
  assert.deepEqual(box.calls, [], 'a visible entry is left alone')
  box.follow(box.entry(-500))
  assert.deepEqual(box.calls.at(-1), { top: 900 - 700 - 178, behavior: 'smooth' }, 'reading backwards brings the entry back, however far')
  box.follow(box.entry(2600))
  assert.deepEqual(box.calls.at(-1), { top: 900 + 2400 - 178, behavior: 'smooth' })
  box.follow(null)
  assert.deepEqual(box.calls.at(-1), { top: 0, behavior: 'smooth' })

  const reduced = contentsBox({ scrollTop: 100, reduced: true })
  reduced.follow(reduced.entry(-50))
  assert.deepEqual(reduced.calls, [{ top: 0, behavior: 'auto' }], 'never above the top, and no glide with reduced motion')
})

test('the closed mobile contents panel is not scrolled; opening it catches up', () => {
  const closed = contentsBox({ width: 600 })
  closed.follow(closed.entry(2600))
  assert.deepEqual(closed.calls, [])
  const open = contentsBox({ width: 600, open: true })
  open.follow(open.entry(2600), 'auto')
  assert.equal(open.calls[0].behavior, 'auto')
  assert.match(section('source/js/main.js', '      window.mobileToc = {', '        close:'), /\.toc-link\.active[\s\S]*autoScrollToc\(link, 'auto'\)[\s\S]*link\.focus/)
})

// The contents click handler and its re-aim (main.js scrollFnToDo) over a fake page. `page.top` is where the clicked
// heading sits in the document, which images loading above it push down; the window scrolls at most to `page.max`.
function contentsJump({ reduced = false, scrollend = true, width = 1280 } = {}) {
  const timers = clock()
  const page = { top: 5000, max: 20000 }
  const scrolls = []
  const listeners = []
  const capturing = options => options === true || Boolean(options && options.capture)
  const off = (type, fn, options) => {
    const index = listeners.findIndex(entry => entry.type === type && entry.fn === fn && entry.capture === capturing(options))
    if (index >= 0) listeners.splice(index, 1)
  }
  const on = (type, fn, options) => {
    if (listeners.some(entry => entry.type === type && entry.fn === fn && entry.capture === capturing(options))) return
    listeners.push({ type, fn, options, capture: capturing(options), once: Boolean(options && options.once) })
  }
  // Capture listeners first, as for an event aimed at the page; one removed on the way does not run.
  const emit = type => listeners.filter(entry => entry.type === type).sort((a, b) => b.capture - a.capture).forEach(entry => {
    if (!listeners.includes(entry)) return
    if (entry.once) off(type, entry.fn, entry.options)
    entry.fn({ type })
  })
  const heading = (id, top) => ({ id, focused: false, attributes: {}, setAttribute (key, value) { this.attributes[key] = value }, focus () { this.focused = true }, getBoundingClientRect: () => ({ top: top() - context.scrollY }) })
  const headings = { first: heading('first', () => 500), merge: heading('merge', () => page.top) }
  const links = Object.keys(headings).map(id => {
    const link = { id, classList: classList(), attributes: {}, getAttribute: name => name === 'href' ? '#' + id : null, setAttribute (key, value) { this.attributes[key] = value }, removeAttribute (key) { delete this.attributes[key] }, getBoundingClientRect: () => ({ top: 10, bottom: 30, height: 20 }) }
    link.closest = () => link
    return link
  })
  let onClick
  const $cardToc = {
    classList: classList(['is-expand']),
    scrollTop: 0,
    clientHeight: 400,
    querySelector: () => null,
    querySelectorAll: selector => selector === '.toc-link' ? links : selector === '.active' ? links.filter(link => link.classList.contains('active')) : [],
    addEventListener: (type, fn) => { if (type === 'click') onClick = fn },
    getBoundingClientRect: () => ({ top: 0, bottom: 400 }),
    scrollTo () {}
  }
  const layout = { classList: classList(), querySelector: selector => selector === '.toc-content' ? $cardToc : null }
  const article = { querySelectorAll: () => Object.values(headings) }
  const context = Object.assign({
    GLOBAL_CONFIG: { isAnchor: false, percent: { toc: false } },
    GLOBAL_CONFIG_SITE: { isToc: true },
    document: { body: { classList: classList() }, documentElement: { scrollTop: 0 }, getElementById: id => Object.assign({ 'article-container': article, 'card-toc': layout }, headings)[id] || null, querySelectorAll: () => [] },
    btf: { throttle: fn => fn, getEleTop: el => el.getBoundingClientRect().top + context.scrollY, scrollBehavior: () => reduced ? 'auto' : 'smooth' },
    innerWidth: width,
    scrollY: 0,
    getComputedStyle: () => ({ scrollMarginTop: '180px', transitionDuration: '0s', transitionDelay: '0s' }),
    // A smooth scroll moves the page later (glideEnds); any other scroll moves it at once.
    scrollTo: ({ top, behavior }) => {
      scrolls.push({ top: Math.round(top), behavior })
      if (behavior !== 'smooth') context.scrollY = Math.min(top, page.max)
    },
    addEventListener: on,
    removeEventListener: off
  }, timers.globals)
  if (scrollend) context.onscrollend = null
  context.window = context
  evaluate(section('source/js/main.js', '  const scrollFnToDo = function () {', '  /**\n   * Rightside'), context, 'scrollFnToDo()')
  // Scroll events, then scrollend, as the browser sends them once a scroll is over.
  const settle = () => {
    emit('scroll')
    timers.advance(0)
    if (scrollend) emit('scrollend')
  }
  return {
    page,
    scrolls,
    timers,
    headings,
    emit,
    settle,
    click: id => onClick({ target: links.find(link => link.id === id), preventDefault () {} }),
    glideEnds: () => {
      context.scrollY = Math.min(scrolls.filter(scroll => scroll.behavior === 'smooth').at(-1).top, page.max)
      settle()
    },
    headingTop: id => headings[id].getBoundingClientRect().top,
    active: () => links.filter(link => link.classList.contains('active')).map(link => link.id),
    watching: () => listeners.filter(entry => entry.type !== 'scroll').map(entry => entry.type),
    options: type => listeners.find(entry => entry.type === type).options
  }
}

test('a contents jump aims again once the glide ends, so images loading on the way leave it on its heading', () => {
  for (const width of [1280, 390]) {
    const jump = contentsJump({ width })
    jump.click('merge')
    assert.deepEqual(jump.scrolls, [{ top: 4820, behavior: 'smooth' }])
    // Lazy images above the heading load during the glide and push it 1463px further down.
    jump.page.top = 6463
    jump.glideEnds()
    assert.deepEqual(jump.scrolls.at(-1), { top: 6283, behavior: 'auto' }, 'set back at once, not with a second glide')
    jump.settle()
    assert.equal(jump.headingTop('merge'), 180)
    assert.deepEqual(jump.active(), ['merge'], 'the clicked entry ends up highlighted')
    assert.equal(jump.scrolls.length, 2)
    assert.deepEqual(jump.watching(), [], 'nothing is left listening once the heading stays put')
    assert.equal(jump.timers.timers.size, 0)
    if (width === 390) assert.equal(jump.headings.merge.focused, true)
  }
})

test('the reader\'s first wheel, touch, press or key ends the re-aim', () => {
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    const jump = contentsJump()
    jump.click('merge')
    assert.deepEqual(jump.watching().sort(), ['keydown', 'pointerdown', 'scrollend', 'touchstart', 'wheel'])
    // Seen before any page handler can stop them, and without holding up scrolling.
    assert.deepEqual({ ...jump.options(type) }, { capture: true, passive: true })
    jump.emit(type)
    assert.deepEqual(jump.watching(), [], type)
    jump.page.top = 6463
    jump.glideEnds()
    assert.equal(jump.scrolls.length, 1, type + ' leaves the page where the reader took it')
  }
})

test('the re-aim stops after three tries and where the page cannot scroll any further', () => {
  const restless = contentsJump()
  restless.click('merge')
  restless.page.top += 300
  restless.glideEnds()
  for (let i = 0; i < 5; i++) {
    restless.page.top += 300
    restless.settle()
  }
  assert.deepEqual(restless.scrolls.map(scroll => scroll.behavior), ['smooth', 'auto', 'auto', 'auto'])
  assert.deepEqual(restless.watching(), [])

  const short = contentsJump()
  short.page.max = 5000
  short.click('merge')
  short.page.top = 6463
  short.glideEnds()
  short.settle()
  assert.deepEqual(short.scrolls.map(scroll => scroll.top), [4820, 6283, 6283])
  assert.deepEqual(short.watching(), [], 'the end of the page ends it')
  assert.equal(short.timers.timers.size, 0)
})

test('a timer stands in for scrollend, and also ends a wait when the jump moves nothing', () => {
  const old = contentsJump({ scrollend: false })
  old.click('merge')
  assert.deepEqual(old.watching().sort(), ['keydown', 'pointerdown', 'touchstart', 'wheel'])
  assert.deepEqual([...old.timers.timers.values()].map(timer => timer.delay), [1000])
  old.page.top = 6463
  old.timers.advance(1000)
  assert.deepEqual(old.scrolls.at(-1), { top: 6283, behavior: 'auto' })
  old.timers.advance(1000)
  assert.deepEqual(old.watching(), [])
  assert.equal(old.scrolls.length, 2)

  // The same entry again: the heading is already in place, the smooth scroll moves nothing and no scrollend comes.
  const again = contentsJump()
  again.click('merge')
  again.glideEnds()
  assert.deepEqual(again.watching(), [])
  again.click('merge')
  assert.deepEqual([...again.timers.timers.values()].map(timer => timer.delay), [3000])
  again.timers.advance(3000)
  assert.deepEqual(again.watching(), [])
  assert.deepEqual(again.scrolls.map(scroll => scroll.behavior), ['smooth', 'smooth'])
})

test('a new contents jump replaces the re-aim of the one before it', () => {
  const jump = contentsJump()
  jump.click('merge')
  jump.click('first')
  assert.equal(jump.watching().length, 5, 'one scrollend and four interrupts')
  jump.glideEnds()
  assert.deepEqual(jump.scrolls.map(scroll => scroll.top), [4820, 320])
  assert.deepEqual(jump.watching(), [])
})

test('under reduced motion a contents jump stays one instant scroll', () => {
  const jump = contentsJump({ reduced: true })
  jump.click('merge')
  assert.deepEqual(jump.scrolls, [{ top: 4820, behavior: 'auto' }])
  assert.deepEqual(jump.watching(), [])
  assert.equal(jump.timers.timers.size, 0)
})
