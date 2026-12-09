'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const vm = require('node:vm')
const yaml = require('js-yaml')
const { classList, clock, compile, evaluate, loadHexo, read, section, settingsRuntime, walk } = require('./helpers')

const utilsSource = read('source/js/utils.js')

function createUtils(globals = {}) {
  const appended = []
  const listeners = {}
  const element = tagName => ({
    tagName: tagName.toUpperCase(),
    attributes: {},
    children: [],
    classList: classList(),
    // href reflects like the DOM property the lightbox fallback reads.
    setAttribute(name, value) { this.attributes[name] = value; if (name === 'href') this.href = value },
    removeAttribute(name) { delete this.attributes[name] },
    appendChild(child) { this.children.push(child); child.parentNode = this },
    remove() { this.removed = true }
  })
  const document = {
    readyState: 'complete',
    head: { appendChild: ele => appended.push(ele) },
    createElement: element,
    querySelectorAll: () => [],
    addEventListener(type, listener) { (listeners[type] = listeners[type] || []).push(listener) },
    removeEventListener(type, listener) { listeners[type] = (listeners[type] || []).filter(other => other !== listener) }
  }
  const context = Object.assign({ document, GLOBAL_CONFIG: {} }, globals)
  context.window = context
  vm.runInNewContext(utilsSource + '\nthis.btf = btf', context)
  return { appended, btf: context.btf, context, element, listeners }
}

test('loadScript and loadCSS fetch each URL once and settle instead of throwing', async () => {
  const { appended, btf } = createUtils()
  const first = btf.loadScript('https://cdn.example/a.js')
  assert.equal(btf.loadScript('https://cdn.example/a.js'), first)
  assert.equal(appended.length, 1)
  assert.equal(appended[0].tagName, 'SCRIPT')
  assert.equal(appended[0].src, 'https://cdn.example/a.js')
  assert.equal(appended[0].async, true)
  appended[0].onload()
  await first

  const css = btf.loadCSS('https://cdn.example/a.css')
  assert.equal(appended[1].rel, 'stylesheet')
  assert.equal(appended[1].href, 'https://cdn.example/a.css')
  appended[1].onerror()
  await assert.rejects(css, /Failed to load https:\/\/cdn\.example\/a\.css/)
  assert.equal(appended[1].removed, true)

  // a failed URL is forgotten, so it can be retried later
  btf.loadCSS('https://cdn.example/a.css')
  assert.equal(appended.length, 3)
})

function lightboxImages(element, count) {
  return Array.from({ length: count }, (_, index) => {
    const parent = element('p')
    const img = { dataset: { lazySrc: `/img/${index}.png` }, src: 'data:image/gif;base64,', title: '', alt: `Shot ${index}`, parentNode: parent }
    parent.insertBefore = (wrapper, child) => { child.parentNode = wrapper }
    return img
  })
}

function lightboxRuntime(extra = {}) {
  const lightbox = { css: 'https://cdn.example/fancybox.css', js: 'https://cdn.example/fancybox.js' }
  const timers = clock()
  const assigned = []
  const binds = []
  const runtime = createUtils(Object.assign({
    GLOBAL_CONFIG: { lightbox },
    Fancybox: { bind: (...args) => binds.push(args) },
    location: { assign: href => assigned.push(href) }
  }, timers.globals, extra))
  const images = lightboxImages(runtime.element, 2)
  const opened = []
  const links = () => images.map(img => img.parentNode)
  let prevented = 0
  const fire = (type, link, extra = {}) => (runtime.listeners[type] || []).slice().forEach(listener => listener(Object.assign({
    type,
    button: 0,
    target: { closest: selector => selector === 'a[data-fancybox]' ? link : null },
    preventDefault() { prevented++ }
  }, extra)))
  const load = (outcome = 'onload') => runtime.appended.forEach(ele => ele[ele.tagName === 'SCRIPT' ? outcome : 'onload']())
  const settle = () => new Promise(resolve => setImmediate(resolve))
  return Object.assign(runtime, { assigned, binds, fire, images, links, load, opened, prevented: () => prevented, settle, timers })
}

test('lightbox wraps article images but fetches Fancybox only when a reader shows intent', async () => {
  const page = lightboxRuntime()
  page.btf.loadLightbox([])
  assert.equal(page.btf.lightboxListening, undefined)

  page.btf.loadLightbox(page.images)
  page.btf.loadLightbox(page.images)
  assert.equal(page.images[0].parentNode.tagName, 'A')
  assert.equal(page.images[0].parentNode.attributes.href, '/img/0.png')
  assert.equal(page.images[1].parentNode.attributes['data-caption'], 'Shot 1')
  assert.deepEqual(page.appended, [], 'nothing is downloaded for readers who never open an image')
  assert.equal(page.listeners.click.length, 1, 'listeners are added once')

  page.fire('pointerover', null)
  assert.deepEqual(page.appended, [], 'moving over the text is not intent')
  page.fire('pointerover', page.links()[0])
  page.fire('focusin', page.links()[1])
  assert.deepEqual(page.appended.map(ele => ele.tagName), ['LINK', 'SCRIPT'])
  for (const type of ['pointerover', 'focusin', 'touchstart']) assert.deepEqual(page.listeners[type], [], `${type} warm-up is removed`)

  page.load()
  await page.btf.lightboxReady
  assert.equal(page.binds.length, 1)
  assert.equal(page.binds[0][0], '[data-fancybox]')
  await page.btf.ensureLightbox()
  assert.equal(page.binds.length, 1, 'Fancybox is bound once')
})

test('an image clicked while Fancybox is loading opens in the lightbox once it is ready', async () => {
  const page = lightboxRuntime()
  page.btf.loadLightbox(page.images)
  const [first, second] = page.links()
  first.click = () => page.opened.push('first')
  second.click = () => page.opened.push('second')

  page.fire('click', first, { metaKey: true })
  assert.equal(page.prevented(), 0, 'modified clicks keep their browser behaviour')
  assert.deepEqual(page.appended, [])
  const busy = link => [link.classList.contains('is-loading'), link.attributes['aria-busy']]
  page.fire('click', first)
  assert.deepEqual(busy(first), [true, 'true'], 'a held click shows at once that it was taken')
  page.fire('click', second)
  assert.equal(page.prevented(), 2, 'an early click does not leave the article')
  assert.deepEqual(page.appended.map(ele => ele.tagName), ['LINK', 'SCRIPT'], 'a click is intent too')
  assert.deepEqual(busy(first), [false, undefined], 'only the latest held click looks busy')
  assert.deepEqual(busy(second), [true, 'true'])

  page.load()
  await page.settle()
  assert.deepEqual(page.opened, ['second'], 'only the latest held click is replayed into Fancybox')
  assert.deepEqual(busy(second), [false, undefined])
  page.timers.advance(10000)
  assert.deepEqual(page.assigned, [], 'the fallback timer is cleared')

  page.fire('click', first)
  assert.equal(page.prevented(), 2, 'clicks pass straight to Fancybox once it is bound')
})

test('lightbox opens the full-size image when Fancybox fails or is slow, and retries on the next click', async () => {
  const failing = lightboxRuntime()
  failing.btf.loadLightbox(failing.images)
  failing.fire('click', failing.links()[0])
  failing.load('onerror')
  await failing.settle()
  assert.deepEqual(failing.assigned, ['/img/0.png'])
  assert.equal(failing.btf.lightboxReady, null, 'the failed attempt is forgotten')
  failing.fire('click', failing.links()[1])
  assert.equal(failing.appended.filter(ele => ele.tagName === 'SCRIPT').length, 2, 'the next click retries')

  const slow = lightboxRuntime()
  slow.btf.loadLightbox(slow.images)
  slow.links()[0].click = () => slow.opened.push('late')
  slow.fire('click', slow.links()[0])
  slow.timers.advance(7999)
  assert.deepEqual(slow.assigned, [], 'a slow but working CDN, shown as busy, gets time to finish')
  slow.timers.advance(1)
  assert.deepEqual(slow.assigned, ['/img/0.png'], 'a stalled CDN does not swallow the click')
  assert.equal(slow.links()[0].classList.contains('is-loading'), false)
  slow.fire('click', slow.links()[1])
  assert.equal(slow.prevented(), 1, 'after one stall the browser opens the next image at once')
  assert.equal(slow.timers.timers.size, 0, 'and nothing waits for the CDN again')
  slow.load()
  await slow.settle()
  assert.deepEqual(slow.opened, [], 'a late Fancybox does not open over the image')
  slow.fire('click', slow.links()[1])
  assert.equal(slow.prevented(), 1, 'once bound, Fancybox takes the clicks')

  const missing = lightboxRuntime({ Fancybox: undefined })
  missing.btf.loadLightbox(missing.images)
  missing.fire('click', missing.links()[0])
  missing.load()
  await missing.settle()
  assert.deepEqual(missing.assigned, ['/img/0.png'], 'a script without Fancybox degrades to the plain link')

  const disabled = createUtils({ GLOBAL_CONFIG: { lightbox: null } })
  disabled.btf.loadLightbox(lightboxImages(disabled.element, 1))
  assert.equal(disabled.appended.length, 0)
  assert.equal(disabled.listeners.click, undefined)
})

test('images rely on native lazy loading: no lazy-load script, options, fallback or blur ship', () => {
  assert.equal(createUtils().btf.lazyloadFallback, undefined)
  assert.doesNotMatch(read('source/js/main.js'), /lazyLoadOptions|LazyLoad::Initialized|islazyload/)
  assert.doesNotMatch(read('layout/includes/head/config.pug'), /islazyload/)
  assert.doesNotMatch(read('source/css/_global/index.styl'), /data-lazy-src/)
  assert.doesNotMatch(read('_config.yml'), /vanilla-lazyload/)
})

test('the lightbox still opens the full image for pages cached with data-lazy-src', () => {
  const lightbox = { css: 'https://cdn.example/fancybox.css', js: 'https://cdn.example/fancybox.js' }
  const { btf, element } = createUtils({ GLOBAL_CONFIG: { lightbox } })
  const [cached, current] = lightboxImages(element, 2)
  delete current.dataset.lazySrc
  current.src = '/img/current.png'
  btf.loadLightbox([cached, current])
  assert.equal(cached.parentNode.attributes.href, '/img/0.png')
  assert.equal(current.parentNode.attributes.href, '/img/current.png')
})

test('contents and anchors tolerate pages that enable the TOC without rendering #card-toc', () => {
  const source = section('source/js/main.js', '  const scrollFnToDo = function () {', '  const rightSideFn = {')
  const listeners = []
  const article = { querySelectorAll: () => [] }
  const run = isAnchor => {
    const context = {
      GLOBAL_CONFIG: { isAnchor, percent: { toc: true } },
      GLOBAL_CONFIG_SITE: { isToc: true },
      document: { getElementById: id => id === 'article-container' ? article : null },
      btf: { throttle: fn => fn, getScrollPercent: () => { throw new Error('no TOC percentage to update') } }
    }
    context.window = Object.assign(context, { scrollY: 120, addEventListener: (type, fn) => listeners.push([type, fn]) })
    evaluate(source, context, 'scrollFnToDo()')
    return context
  }

  assert.equal(run(false).mobileToc, undefined)
  assert.equal(listeners.length, 0)
  const withAnchor = run(true)
  assert.equal(withAnchor.mobileToc, undefined)
  assert.doesNotThrow(() => withAnchor.tocScrollFn())
})

function scrollRuntime(scrollHeight) {
  const writes = []
  const rightside = { classList: classList(), style: { set cssText(value) { writes.push(value) } } }
  const header = { classList: classList(['fixed']) }
  let onScroll
  const context = {
    GLOBAL_CONFIG: { percent: { rightside: false } },
    document: { body: { scrollHeight }, documentElement: { scrollTop: 0 }, getElementById: id => ({ rightside, 'page-header': header })[id] },
    btf: { throttle: fn => fn },
    innerHeight: 800,
    scrollY: 0,
    addEventListener: (type, fn) => { onScroll = fn },
    getComputedStyle: () => { throw new Error('scroll ticks must not force style recalculation') }
  }
  context.window = context
  evaluate(section('source/js/main.js', '  const scrollFn = function () {', '  /**\n  * toc,anchor'), context, 'scrollFn()')
  const scrollTo = top => { context.scrollY = top; onScroll() }
  return { writes, rightside: rightside.classList, header: header.classList, scrollTo, hasListener: () => Boolean(onScroll) }
}

test('rightside visibility and the nav-fixed hook follow scroll state through classes only', () => {
  const page = scrollRuntime(4000)
  assert.equal(page.rightside.contains('is-shown'), false, 'hidden controls start out of reach')
  page.scrollTo(300)
  page.scrollTo(600)
  assert.ok(page.rightside.contains('is-shown'))
  assert.ok(page.header.contains('nav-fixed'))
  assert.ok(page.header.contains('fixed'), 'the CSS pin is never touched by the scroll handler')
  page.scrollTo(0)
  assert.equal(page.rightside.contains('is-shown'), false)
  assert.equal(page.header.contains('nav-fixed'), false)
  page.scrollTo(300)
  assert.ok(page.rightside.contains('is-shown'))
  assert.equal(page.rightside.contains('is-pinned'), false)
  assert.deepEqual(page.writes, [], 'no inline styles: the transform used to push the buttons over the text')
})

test('back to top hands keyboard focus to the header before the controls hide', () => {
  const run = active => {
    const scrolls = []
    const header = {
      attributes: {},
      listeners: {},
      focused: [],
      setAttribute (key, value) { this.attributes[key] = value },
      removeAttribute (key) { delete this.attributes[key] },
      // Spread: objects made inside the vm context have another realm's prototype.
      addEventListener (type, listener, options) { this.listeners[type] = { listener, options: { ...options } } },
      focus (options) { this.focused.push({ ...options }) }
    }
    const context = {
      btf: { scrollToDest: (...args) => scrolls.push(args) },
      document: { activeElement: active, getElementById: id => id === 'page-header' ? header : null }
    }
    const actions = evaluate('', context, '({' + section('source/js/main.js', '    scrollToTop:', '    hideAsideBtn:') + '})')
    actions.scrollToTop()
    return { header, scrolls }
  }
  const keyboard = run({ closest: selector => selector === '#rightside' ? {} : null })
  assert.deepEqual(keyboard.scrolls, [[0, 500]])
  assert.deepEqual(keyboard.header.focused, [{ preventScroll: true }], 'focus follows the page up instead of falling to <body>')
  assert.equal(keyboard.header.attributes.tabindex, '-1')
  assert.deepEqual(keyboard.header.listeners.blur.options, { once: true })
  keyboard.header.listeners.blur.listener()
  assert.equal(keyboard.header.attributes.tabindex, undefined, 'the header leaves no trace in the tab order')

  const pointer = run({ closest: () => null })
  assert.deepEqual(pointer.header.focused, [], 'focus elsewhere (a Safari click focuses nothing) stays put')
  assert.match(read('source/css/toybox-theme.css'), /#page-header\[tabindex='-1'\]:focus \{ outline: none; \}/)
})

test('a page too short to scroll pins its controls without a scroll listener', () => {
  const page = scrollRuntime(700)
  assert.ok(page.rightside.contains('is-shown'))
  assert.ok(page.rightside.contains('is-pinned'))
  assert.equal(page.hasListener(), false)
})

test('hidden rightside controls cannot be clicked or focused and never shift sideways', () => {
  const css = read('source/css/_layout/rightside.styl')
  const hidden = css.slice(css.indexOf('#rightside'), css.indexOf('&.is-shown'))
  assert.match(hidden, /visibility: hidden/)
  assert.match(hidden, /pointer-events: none/)
  assert.match(hidden, /visibility 0s linear var\(--motion-fast\)/, 'visibility flips only after the fade-out')
  assert.match(css, /&\.is-shown[\s\S]*visibility: visible[\s\S]*pointer-events: auto/)
  assert.match(css, /body\.toybox-toc-open &/, 'the open mobile contents panel is not covered')
  assert.doesNotMatch(css + read('source/js/main.js'), /translateX\(-58px\)|transition: all/)
})

test('the theme pins the navigation from the first frame and keeps Butterfly nav colours out', () => {
  assert.equal(yaml.load(read('_config.yml')).nav.fixed, true)
  const head = read('source/css/_layout/head.styl')
  assert.doesNotMatch(head, /nav-visible|\$light-blue/)
  // Only the first-frame .fixed class may pin #nav; the scroll-added hook must not pop it out of the flow.
  for (const file of ['source/css/toybox-theme.css', 'source/css/paper-stage.css']) {
    assert.doesNotMatch(read(file), /\.nav-fixed[^{}]*\{[^}]*(position: fixed|padding-top)/, file)
  }

  const css = read('source/css/toybox-theme.css')
  // The last block for the query: the navigation one comes after the collection one.
  const block = query => css.slice(css.lastIndexOf(`@media ${query} {`), css.indexOf('\n}', css.lastIndexOf(`@media ${query} {`)))
  // The rail's 152px offset clears the pinned bar; with nav.fixed: false the header scrolls away. :where() keeps
  // the rule as weak as the base one, so the narrow-screen static rail and the short-screen offset still win.
  assert.match(css, /\.toybox-collection-view :where\(#page-header:not\(\.fixed\) ~ #content-inner\) \.toybox-collection-rail \{ top: 24px; max-height: calc\(100vh - 48px\); max-height: calc\(100svh - 48px\); \}/)
  // Fragment jumps (heading links, the skip link) and focus scrolling land below the pinned bar on non-article pages.
  const padding = value => `html:has(> body.toybox-theme:not(.toybox-post) #page-header.fixed) { scroll-padding-top: ${value}; }`
  // Top-level rules start the line; one-line @media (hover: hover) wrappers sit before it, so it is no longer before every @media.
  assert.ok(css.split('\n').includes(padding('144px')), '128px bar')
  assert.ok(block('(max-width: 900px)').includes(padding('104px')), '88px bar')
  assert.ok(block('(max-height: 500px)').includes(padding('auto')), 'the bar scrolls away on short screens')
})

test('short viewports let the pinned bar and the reading toolbar scroll away', () => {
  const css = read('source/css/toybox-theme.css')
  // Several blocks may share a query (search keeps its own short-screen rules next to the dialog styles).
  const blocks = query => {
    const found = []
    for (let start = css.indexOf(`@media ${query} {`); start >= 0; start = css.indexOf(`@media ${query} {`, start + 1)) {
      found.push(css.slice(start, css.indexOf('\n}', start)))
    }
    assert.ok(found.length, query)
    return found
  }
  const block = query => blocks(query).join('\n')
  const short = blocks('(max-height: 500px)').find(css => css.includes('#page-header')) || ''
  assert.match(short, /body\.toybox-theme #page-header\.fixed #nav, body\.toybox-post #page-header #nav \{ position: absolute; \}/, 'covers the first-frame .fixed pin too')
  assert.match(short, /\.toybox-reader-toolbar \{ position: static; \}/)
  assert.match(short, /scroll-margin-top: 24px/)
  assert.doesNotMatch(short, /nav-visible|collection-rail/, 'the static mobile rail keeps max-height: none')
  assert.match(block('(min-width: 901px) and (max-height: 500px)'), /collection-rail \{ top: 16px;/)
  const shortPhone = block('(max-width: 900px) and (max-height: 500px)')
  assert.match(shortPhone, /#card-toc\.pixel-manual-index \{ top: 8px;/)
  // The toolbar holds the only contents button on narrow article pages; once it scrolls away the rightside one takes over.
  assert.match(css, /body\.toybox-post #mobile-toc-button \{ display: none !important; \}/)
  assert.match(shortPhone, /body\.toybox-post #rightside #mobile-toc-button \{ display: grid !important; \}/)
  assert.ok(css.indexOf(short) > css.lastIndexOf('@media (max-width: 900px) {'), 'the overrides follow the rules they replace')
})

test('the rightside contents button opens the panel as a disclosure, like the toolbar one', () => {
  const button = name => ({ name, attributes: {}, setAttribute (key, value) { this.attributes[key] = value } })
  const reader = button('reader')
  const rightside = button('rightside')
  const layout = { classList: classList(), querySelector: selector => selector === '.toc-content' ? contents : null }
  const contents = { classList: classList(), querySelectorAll: () => [], querySelector: () => null, addEventListener () {} }
  const body = { classList: classList() }
  const context = {
    GLOBAL_CONFIG: { isAnchor: false, percent: {} },
    GLOBAL_CONFIG_SITE: { isToc: true },
    document: {
      body,
      getElementById: id => ({ 'article-container': { querySelectorAll: () => [] }, 'card-toc': layout, 'mobile-toc-button': rightside })[id],
      querySelectorAll: selector => selector === '[data-reader-action="toc"], #mobile-toc-button' ? [reader, rightside] : []
    },
    btf: { throttle: fn => fn },
    setTimeout: () => 0,
    clearTimeout () {},
    getComputedStyle: () => ({ transitionDuration: '0s', transitionDelay: '0s' })
  }
  context.window = Object.assign(context, { addEventListener () {} })
  evaluate(section('source/js/main.js', '  const scrollFnToDo = function () {', '  /**\n   * Rightside'), context, 'scrollFnToDo()')
  assert.deepEqual(rightside.attributes, { 'aria-controls': 'card-toc', 'aria-expanded': 'false' })
  context.mobileToc.open(rightside)
  assert.ok(layout.classList.contains('is-open') && body.classList.contains('toybox-toc-open'))
  assert.equal(reader.attributes['aria-expanded'], 'true')
  assert.equal(rightside.attributes['aria-expanded'], 'true')
  context.mobileToc.close()
  assert.equal(rightside.attributes['aria-expanded'], 'false')
  assert.equal(reader.attributes['aria-expanded'], 'false')
})

function drawerRuntime() {
  const focused = []
  const element = name => ({ name, classList: classList(), attributes: {}, setAttribute(key, value) { this.attributes[key] = value }, focus() { focused.push(name) } })
  const toggle = element('toggle')
  const mask = element('mask')
  const menus = element('menus')
  const firstLink = element('first link')
  menus.contains = node => node === firstLink
  const body = { clientWidth: 1000, style: {} }
  const document = {
    body,
    activeElement: null,
    querySelector: selector => ({ '#toggle-menu button': toggle, '#sidebar-menus a[href]': firstLink })[selector],
    getElementById: id => ({ 'menu-mask': mask, 'sidebar-menus': menus })[id]
  }
  const context = { document, window: { innerWidth: 1015 } }
  const sidebarFn = evaluate('var mobileSidebarOpen = false\n' + section('source/js/main.js', '  const $toggleMenu =', '  /**\n   * 代碼'), context, 'sidebarFn')
  return { body, context, document, firstLink, focused, mask, menus, sidebarFn, toggle }
}

test('the mobile drawer opens as a disclosure and hands focus back when it closes', () => {
  const drawer = drawerRuntime()
  drawer.sidebarFn.open()
  assert.ok(drawer.menus.classList.contains('open'), 'pixel-anim-toggle.js relies on #sidebar-menus.open')
  assert.ok(drawer.mask.classList.contains('is-open'))
  assert.equal(drawer.toggle.attributes['aria-expanded'], 'true')
  assert.equal(drawer.context.mobileSidebarOpen, true)
  assert.deepEqual(drawer.focused, ['first link'])
  assert.deepEqual({ ...drawer.body.style }, { paddingRight: '15px', overflow: 'hidden' })

  drawer.document.activeElement = drawer.firstLink
  drawer.sidebarFn.close()
  assert.equal(drawer.menus.classList.contains('open'), false)
  assert.equal(drawer.mask.classList.contains('is-open'), false, 'the mask stops taking taps at once, not after an animation')
  assert.equal(drawer.toggle.attributes['aria-expanded'], 'false')
  assert.deepEqual(drawer.focused, ['first link', 'toggle'], 'focus never stays on a hidden drawer link')

  drawer.document.activeElement = null
  drawer.sidebarFn.open()
  drawer.sidebarFn.close()
  assert.deepEqual(drawer.focused.slice(2), ['first link'], 'a tap on the mask leaves focus where the pointer put it')
  drawer.sidebarFn.close(true)
  assert.equal(drawer.focused.at(-1), 'toggle')
})

test('the drawer is a named toggle that Escape closes and closed links cannot be reached', () => {
  const nav = compile('layout/includes/header/nav.pug')({
    theme: { nav: { logo: '/logo.png', display_title: true }, local_search: { enable: false } },
    config: { title: 'Site' },
    url_for: value => value,
    partial: () => '',
    toybox_text: key => key === 'nav.menu' ? 'Menu' : key
  })
  assert.match(nav, /<div id="toggle-menu"><button type="button" aria-label="Menu" title="Menu" aria-controls="sidebar-menus" aria-expanded="false"[^>]*><i class="fas fa-bars fa-fw" aria-hidden="true"><\/i><\/button>/)
  const main = read('source/js/main.js')
  assert.match(main, /if \(mobileSidebarOpen\) sidebarFn\.close\(true\)\n\s+else sidebarFn\.open\(\)/)
  assert.match(section('source/js/main.js', "  document.addEventListener('keydown'", '  /**'), /if \(mobileSidebarOpen\) \{\n(?:\s+event\.preventDefault\(\)\n)?\s+sidebarFn\.close\(true\)/)
  assert.doesNotMatch(main, /to_hide|animationend/)

  const css = read('source/css/_layout/sidebar.styl')
  const closed = name => css.slice(css.indexOf(name), css.indexOf('&.', css.indexOf(name)))
  for (const name of ['#menu-mask', '#sidebar-menus']) {
    assert.match(closed(name), /visibility: hidden/, name)
    assert.match(closed(name), /visibility 0s linear var\(--motion-fast\)/, name)
    assert.doesNotMatch(closed(name), /transition: all/, name)
  }
  assert.match(closed('#menu-mask'), /pointer-events: none/)
  // The global `a { transition: all }` would also transition the inherited visibility, keeping the links
  // hidden (and refusing focus) for the first frames after the panel opens.
  const reset = read('source/css/toybox-theme.css').match(/#sidebar-menus a, body\.toybox-theme #card-toc a \{ transition-property: ([^;]+);/)
  assert.ok(reset, 'drawer and contents links have their own transition list')
  assert.doesNotMatch(reset[1], /all|visibility/)
  assert.match(read('source/css/_global/function.styl'), /animation: sidebarItem var\(--motion-base\) var\(--ease-out\) both/)
})

function relativeClock() {
  const now = Date.parse('2026-12-08T12:00:00Z')
  class FixedDate extends Date { static now () { return now } }
  return { FixedDate, ago: ms => new Date(now - ms).toISOString() }
}
const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

test('diffDate speaks the picked language and gives up after a year instead of printing a UTC date', () => {
  const { FixedDate, ago } = relativeClock()
  const { settings } = settingsRuntime()
  const { btf } = createUtils({ Date: FixedDate, ToyboxSettings: settings })
  settings.applyLocale('en', false)
  assert.equal(btf.diffDate(ago(30 * 1000)), 'Just now')
  assert.equal(btf.diffDate(ago(MINUTE)), '1 minute ago')
  assert.equal(btf.diffDate(ago(5 * MINUTE)), '5 minutes ago')
  assert.equal(btf.diffDate(ago(DAY + MINUTE)), '1 day ago')
  assert.equal(btf.diffDate(ago(45 * DAY)), '1 month ago')
  assert.equal(btf.diffDate(ago(200 * DAY)), '6 months ago')
  assert.equal(btf.diffDate(ago(361 * DAY)), null, 'more than 12 months: the caller keeps the server date')
  assert.equal(btf.diffDate('not a date'), null)
  settings.applyLocale('zh-TW', false)
  assert.equal(btf.diffDate(ago(3 * 60 * MINUTE)), '3 小時前')

  // Without toybox-settings.js the server-language suffixes from GLOBAL_CONFIG still apply.
  const legacy = createUtils({ Date: FixedDate, GLOBAL_CONFIG: { dateSuffix: { just: '刚刚', min: '分钟前', hour: '小时前', day: '天前', month: '个月前' } } }).btf
  assert.equal(legacy.diffDate(ago(2 * DAY)), '2 天前')
  assert.equal(legacy.diffDate(ago(10)), '刚刚')
})

test('btf.relativeDate converts the stamps under a root, keeps old dates and relabels the tooltips', () => {
  const { FixedDate, ago } = relativeClock()
  const { settings } = settingsRuntime()
  const stamp = (datetime, text, title, key) => {
    const attributes = { datetime, title }
    return { previousElementSibling: { dataset: { toyboxI18n: key } }, textContent: text, attributes, getAttribute: name => name in attributes ? attributes[name] : null, setAttribute (name, value) { attributes[name] = value } }
  }
  const fresh = stamp(ago(3 * DAY), '2026-12-05', '发表于 2026-12-05 20:00:00', 'post.created')
  // Created at 00:30 in UTC+8, i.e. still the previous day in UTC.
  const old = stamp('2018-10-20T16:30:00.000Z', '2018-10-21', '更新于 2018-10-21 00:30:00', 'post.updated')
  const selectors = []
  const root = { querySelectorAll: selector => { selectors.push(selector); return [fresh, old] } }
  const { btf } = createUtils({ Date: FixedDate, ToyboxSettings: settings, GLOBAL_CONFIG: { relativeDate: { post: true, homepage: false } } })

  btf.relativeDate(root)
  assert.deepEqual(selectors, ['time[datetime][title]', '#post-meta time[datetime]'], 'every labelled tooltip, relative text only where configured')
  assert.equal(fresh.textContent, '3 天前')
  assert.equal(old.textContent, '2018-10-21', 'the server-rendered local date is kept')
  assert.equal(old.attributes.title, '更新于 2018-10-21 00:30:00')

  settings.applyLocale('en', false)
  btf.relativeDate(root)
  btf.relativeDate(root)
  assert.equal(fresh.textContent, '3 days ago')
  assert.equal(fresh.attributes.title, 'Created 2026-12-05 20:00:00')
  assert.equal(old.textContent, '2018-10-21')
  assert.equal(old.attributes.title, 'Updated 2018-10-21 00:30:00')

  const both = createUtils({ Date: FixedDate, ToyboxSettings: settings, GLOBAL_CONFIG: { relativeDate: { post: true, homepage: true } } })
  both.context.document.querySelectorAll = selector => { selectors.push(selector); return [] }
  both.btf.relativeDate()
  assert.equal(selectors.at(-1), '#post-meta time[datetime], #recent-posts time[datetime]', 'the root defaults to the document')
  selectors.length = 0
  createUtils({ GLOBAL_CONFIG: { relativeDate: { post: false, homepage: false } } }).btf.relativeDate(root)
  assert.deepEqual(selectors, [], 'without relative dates or toybox-settings.js nothing is queried')

  // Dates in the plain date format (the home cards by default) still relabel their tooltips, never their text.
  settings.applyLocale('zh-CN', false)
  const card = stamp(ago(3 * DAY), '2026-12-05', '发表于 2026-12-05 20:00:00', 'post.created')
  const custom = stamp(ago(3 * DAY), '2026-12-05', 'Gepost 2026-12-05 20:00:00', 'post.created')
  const plain = createUtils({ Date: FixedDate, ToyboxSettings: settings, GLOBAL_CONFIG: { relativeDate: { post: false, homepage: false } } })
  const cards = { querySelectorAll: selector => { selectors.push(selector); return [card, custom] } }
  plain.btf.relativeDate(cards)
  settings.applyLocale('zh-TW', false)
  plain.btf.relativeDate(cards)
  assert.deepEqual(selectors, ['time[datetime][title]', 'time[datetime][title]'])
  assert.equal(card.attributes.title, '發表於 2026-12-05 20:00:00')
  assert.equal(card.textContent, '2026-12-05')
  assert.equal(custom.attributes.title, 'Gepost 2026-12-05 20:00:00', 'a label no dictionary knows is left alone')

  const main = read('source/js/main.js')
  assert.match(main, /btf\.relativeDate\(\)\n\s+document\.addEventListener\('toybox:locale-change', \(\) => \{ btf\.relativeDate\(\) \}\)/)
  assert.doesNotMatch(main, /style\.display = 'inline'/)
  assert.doesNotMatch(read('source/css/_layout/head.styl') + read('layout/includes/head/noscript.pug'), /\btime\b/, 'dates are never hidden while waiting for scripts')
})

test('btf.relativeDate mirrors a refreshed card stamp into its aria-hidden hand date', () => {
  const { FixedDate, ago } = relativeClock()
  const { settings } = settingsRuntime()
  settings.applyLocale('en', false)
  const time = { textContent: '2026-12-05', getAttribute: key => key === 'datetime' ? ago(3 * DAY) : null }
  const anchor = { textContent: '2026-12-05', parentElement: { querySelector: selector => selector === '.post-meta-date' ? stamp : null } }
  const stamp = { querySelectorAll: selector => selector === 'time' ? [time] : [] }
  const root = {
    querySelector: () => null,
    querySelectorAll: selector => selector === '#recent-posts time[datetime]' ? [time] : selector === '.toybox-hand-date' ? [anchor] : []
  }
  const { btf } = createUtils({ Date: FixedDate, ToyboxSettings: settings, GLOBAL_CONFIG: { relativeDate: { post: false, homepage: true } } })
  btf.relativeDate(root)
  assert.equal(time.textContent, '3 days ago')
  assert.equal(anchor.textContent, '3 days ago')
})

function copyRuntime({ clipboard, exec = true } = {}) {
  const timers = clock()
  const { settings } = settingsRuntime()
  settings.applyLocale('en', false)
  const figureClasses = classList()
  const reads = []
  const execs = []
  const node = { get innerText () { reads.push(figureClasses.contains('copy-true')); return 'let a = 1\nlet b = 2' } }
  const figure = { classList: figureClasses, querySelector: selector => selector === 'table .code pre' ? node : null }
  const notice = { textContent: '', style: {} }
  const selection = { ranges: [], removeAllRanges () { this.ranges = [] }, addRange (range) { this.ranges.push(range) } }
  const context = Object.assign({
    isPrismjs: false,
    GLOBAL_CONFIG: { copy: { success: '复制成功', noSupport: '浏览器不支持' } },
    navigator: clipboard ? { clipboard } : {},
    ToyboxSettings: settings,
    getSelection: () => selection,
    document: {
      createRange: () => ({ selectNodeContents (target) { this.target = target } }),
      execCommand: command => {
        execs.push({ command, shown: figureClasses.contains('copy-true'), selected: selection.ranges[0].target === node })
        return exec
      }
    }
  }, timers.globals)
  context.window = context
  const tools = evaluate(section('source/js/main.js', '    // Copy feedback says', '    const highlightShrinkFn'), context, '({ copyCode, showCopyNotice })')
  const click = async () => tools.showCopyNotice(notice, await tools.copyCode(figure))
  return { click, context, execs, figureClasses, notice, reads, timers }
}

test('code copy reports success only when the copy worked, in the picked language', async () => {
  const written = []
  const page = copyRuntime({ clipboard: { writeText: text => { written.push(text); return Promise.resolve() } } })
  await page.click()
  assert.deepEqual(written, ['let a = 1\nlet b = 2'])
  assert.deepEqual(page.reads, [true], 'collapsed code is rendered while it is read')
  assert.equal(page.figureClasses.contains('copy-true'), false)
  assert.equal(page.notice.textContent, '', 'emptied first so a repeated message is announced again')
  page.timers.frame()
  assert.equal(page.notice.textContent, 'Copied')
  assert.equal(page.notice.style.opacity, 1)

  page.timers.advance(1000)
  await page.click()
  page.timers.frame()
  page.timers.advance(1000)
  assert.equal(page.notice.style.opacity, 1, 'a second click restarts the timer instead of hiding early')
  page.timers.advance(200)
  assert.equal(page.notice.style.opacity, 0)

  const denied = copyRuntime({ clipboard: { writeText: () => Promise.reject(new Error('denied')) } })
  await denied.click()
  denied.timers.frame()
  assert.deepEqual(denied.execs, [{ command: 'copy', shown: true, selected: true }], 'a rejected clipboard write falls back to execCommand')
  assert.equal(denied.notice.textContent, 'Copied')

  const failing = copyRuntime({ exec: false })
  await failing.click()
  failing.timers.frame()
  assert.equal(failing.notice.textContent, 'Copy failed', 'execCommand returning false is a failure')
  assert.equal(failing.notice.style.opacity, 1, 'the failure is visible')
  failing.timers.advance(2400)
  assert.equal(failing.notice.style.opacity, 0)

  const legacy = copyRuntime({ exec: false })
  legacy.context.ToyboxSettings = undefined
  await legacy.click()
  legacy.timers.frame()
  assert.equal(legacy.notice.textContent, '浏览器不支持', 'GLOBAL_CONFIG.copy is the fallback without toybox-settings.js')

  assert.match(read('source/js/main.js'), /highlightCopyFn\(this, e\.target\)/)
})

// addHighlightTool over fake code blocks with highlightHeightLimit 200 (blocks over 230px get the expand button).
function highlightRuntime(plugin, blocks) {
  const element = tagName => ({
    tagName: tagName.toUpperCase(),
    attributes: {},
    listeners: {},
    classList: classList(),
    set className (value) { this.classList = classList(value.split(/\s+/).filter(Boolean)) },
    setAttribute (key, value) { this.attributes[key] = value },
    addEventListener (type, listener) { this.listeners[type] = listener }
  })
  const selector = plugin === 'highlightjs' ? 'figure.highlight' : 'pre[class*="language-"]'
  const context = {
    GLOBAL_CONFIG: { highlight: { plugin, highlightCopy: true, highlightLang: true, highlightHeightLimit: 200 } },
    GLOBAL_CONFIG_SITE: {},
    btf: { wrap: block => block.wrap() },
    document: {
      querySelectorAll: query => query === selector ? blocks : [],
      createDocumentFragment: () => ({ children: [], appendChild (child) { this.children.push(child) } }),
      createElement: element
    }
  }
  evaluate(section('source/js/main.js', '  const addHighlightTool = function () {', '  /**\n   * PhotoFigcaption'), context, 'addHighlightTool()')
}

test('tall code blocks are measured in one pass and get a keyboard expand button that never blinks', () => {
  const log = []
  const figure = height => ({
    get offsetHeight () { log.push('read'); return height },
    getAttribute: () => 'highlight js',
    insertBefore (fragment) { log.push('write'); this.inserted = fragment.children }
  })
  const figures = [figure(900), figure(120), figure(700)]
  highlightRuntime('highlightjs', figures)
  assert.deepEqual(log, ['read', 'read', 'read', 'write', 'write', 'write'], 'no layout is forced between insertions')
  assert.deepEqual(figures.map(item => item.inserted.length), [2, 1, 2], 'only the tall blocks get the expand control')

  // A bare Prism pre carries 22px of padding and border that its figure.highlight wrapper takes away.
  const prismLog = []
  const pre = (bare, wrapped) => {
    const block = {
      wrapped: false,
      get offsetHeight () { prismLog.push('read'); return block.wrapped ? wrapped : bare },
      getAttribute: name => name === 'data-language' ? 'js' : null,
      wrap () { prismLog.push('wrap'); block.wrapped = true },
      parentNode: { insertBefore (fragment) { prismLog.push('write'); block.inserted = fragment.children } }
    }
    return block
  }
  const pres = [pre(252, 230), pre(422, 400)]
  highlightRuntime('prismjs', pres)
  assert.deepEqual(prismLog, ['wrap', 'wrap', 'read', 'read', 'write', 'write'], 'wrapped first, then one read pass')
  assert.deepEqual(pres.map(item => item.inserted.length), [1, 2], 'a Prism block is measured as it is collapsed, once wrapped')

  const button = figures[0].inserted[1]
  assert.equal(button.tagName, 'BUTTON')
  assert.ok(button.classList.contains('code-expand-btn'))
  assert.equal(button.attributes.type, 'button')
  assert.equal(button.attributes['aria-expanded'], 'false')
  assert.equal(button.attributes['data-toybox-i18n-aria'], 'post.expandCode')
  button.listeners.click.call(button)
  assert.equal(button.attributes['aria-expanded'], 'true')
  assert.ok(button.classList.contains('expand-done'))
  button.listeners.click.call(button)
  assert.equal(button.attributes['aria-expanded'], 'false')

  const css = read('source/css/_highlight/highlight.styl')
  assert.doesNotMatch(css, /code-expand-key|infinite/)
  assert.match(css, /\.code-expand-btn\n[\s\S]*?border: 0[\s\S]*?box-shadow: none/, 'the theme button chrome is reset')
  // The open block reserves the button's full height below its last line.
  assert.match(css, /\.code-expand-btn\n[\s\S]*?\n {6}height: \$code-expand-height\n/)
  assert.match(css, /&\.expand-done[\s\S]*?& \+ pre\n\s+margin-bottom: \$code-expand-height\n/)
})

test('back-to-top and contents jumps skip the glide under reduced motion; infinite animations come to rest', () => {
  const run = reduce => {
    const scrolls = []
    const { btf, context } = createUtils({
      matchMedia: query => ({ matches: reduce && query === '(prefers-reduced-motion: reduce)' }),
      pageYOffset: 900,
      scrollTo: (...args) => scrolls.push(args.length === 1 ? { ...args[0] } : args),
      requestAnimationFrame: () => assert.fail('no frame-by-frame scrolling')
    })
    context.document.getElementById = () => ({ classList: classList(['fixed']) })
    context.document.documentElement = { style: { scrollBehavior: '' } }
    btf.scrollToDest(0, 500)
    return { behavior: btf.scrollBehavior(), scrolls }
  }
  assert.deepEqual(run(true), { behavior: 'auto', scrolls: [[0, 0]] }, 'a jump, clamped to the top of the page')
  assert.deepEqual(run(false), { behavior: 'smooth', scrolls: [{ top: 0, behavior: 'smooth' }] })

  const contents = section('source/js/main.js', '      // toc元素點擊', '      // Centre the active entry')
  assert.match(contents, /const behavior = btf\.scrollBehavior\(\)\n\s+window\.scrollTo\(\{ top: [^\n]+, behavior \}\)/)
  assert.doesNotMatch(contents, /matchMedia/)
  const reduced = read('source/css/toybox-theme.css').match(/@media \(prefers-reduced-motion: reduce\) \{[^\n]*/)[0]
  for (const declaration of ['animation-iteration-count: 1 !important', 'animation-delay: 0s !important', 'transition-delay: 0s !important']) {
    assert.ok(reduced.includes(declaration), declaration)
  }
})

test('printing leaves lazy images to the browser: nothing switches them to eager on beforeprint', () => {
  // Chrome loads the lazy images it deferred when printing starts and waits for them before it lays the pages out.
  // Images a beforeprint handler had switched to eager were no longer deferred, so it laid the pages out at once, and
  // those still loading, with no size yet, dropped out of the printout.
  for (const relative of [...walk('source/js', /\.js$/), ...walk('layout', /\.pug$/)]) {
    assert.doesNotMatch(read(relative), /beforeprint|afterprint|matchMedia\(\s*['"]print/, relative)
  }
  assert.doesNotMatch(read('source/css/toybox-theme.css'), /beforeprint/, 'no comment promises a print handler')
})

test('print styles drop the page furniture, wrap code and print dark mode in the light palette', () => {
  const css = read('source/css/toybox-theme.css')
  const print = css.slice(css.indexOf('@media print {'))
  const rules = [...print.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.replace(/\/\*[\s\S]*?\*\//g, '').trim(), body }))
  const hidden = rules.filter(rule => /display: none/.test(rule.body)).map(rule => rule.selector).join(', ')
  for (const selector of ['#nav', '#rightside', '#footer', '#local-search', '#toybox-preferences-panel', '.exit-readmode', '.toybox-post-back', '.tag_share .social-share', '#pagination', '.relatedPosts', '.highlight-tools', 'figure.highlight .gutter']) {
    assert.ok(hidden.includes(selector), selector + ' is printed')
  }
  assert.doesNotMatch(hidden, /post-copyright/, 'the copyright notice is kept')
  assert.ok(rules.some(rule => rule.selector === 'body.toybox-theme #page-header' && /padding-top: 0 !important/.test(rule.body)), 'no blank band where the fixed nav was')
  assert.ok(rules.some(rule => /white-space: pre-wrap !important; overflow-wrap: anywhere !important/.test(rule.body)), 'long code lines wrap')
  // A code block longer than a page must be allowed to split. Highlight.js renders the whole block as one
  // table row (figure.highlight > table > tr > td.gutter + td.code), so a rule that keeps rows whole must be
  // followed by one that lets that row split again.
  const codeRow = rules.findIndex(rule => rule.selector === 'body.toybox-theme #article-container figure.highlight tr')
  assert.ok(codeRow >= 0 && /break-inside: auto; page-break-inside: auto/.test(rules[codeRow].body), 'highlight.js rows split')
  rules.forEach((rule, index) => {
    if (!/break-inside: avoid/.test(rule.body)) return
    assert.doesNotMatch(rule.selector, /highlight|pre/)
    if (/\btr\b/.test(rule.selector)) assert.ok(index < codeRow, rule.selector + ' is overridden for code rows')
  })

  const declarations = (source, selector) => {
    const start = source.indexOf(selector + ' {')
    assert.ok(start >= 0, selector)
    // Comments may sit between declarations (the token blocks explain their contrast choices).
    const body = source.slice(source.indexOf('{', start) + 1, source.indexOf('}', start)).replace(/\/\*[\s\S]*?\*\//g, '')
    return Object.fromEntries(body.split(';').map(item => item.trim()).filter(Boolean).map(item => [item.slice(0, item.indexOf(':')).trim(), item.slice(item.indexOf(':') + 1).trim()]))
  }
  const tokens = read('source/css/cartridge-tokens.css')
  const light = declarations(tokens, '\nbody.toybox-theme')
  const dark = declarations(tokens, "[data-theme='dark'] body.toybox-theme")
  const printed = declarations(print, "[data-theme='dark'] body.toybox-theme")
  assert.deepEqual(Object.keys(printed).sort(), Object.keys(dark).sort(), 'every dark token is reset for paper')
  for (const name of Object.keys(dark)) assert.equal(printed[name], light[name], name + ' must mirror its light value')
  const lightCode = declarations(css, '\nbody.toybox-post #article-container .highlight')
  const darkCode = declarations(css, "[data-theme='dark'] body.toybox-post #article-container .highlight")
  const printedCode = declarations(print, "[data-theme='dark'] body.toybox-post #article-container .highlight")
  assert.deepEqual(Object.keys(printedCode).sort(), Object.keys(darkCode).sort(), 'print resets every dark syntax colour')
  for (const name of Object.keys(printedCode)) assert.equal(printedCode[name], lightCode[name], name)
  assert.match(print, /\[data-theme='dark'\] body\.toybox-post #article-container a, [^{]*\{ color: var\(--accent-secondary-depth\); \}/)
  // With backgrounds printed, the canvas fills the page margins in the colour of its color-scheme. The print rule
  // repeats the screen rule's selector and comes after it in index.css; plain html would lose to it on specificity.
  assert.match(tokens, /\nhtml\[data-theme='dark'\] \{ color-scheme: dark; \}/)
  assert.ok(rules.some(rule => rule.selector === "html[data-theme='dark']" && rule.body.trim() === 'color-scheme: light;'), 'dark mode prints on a light canvas')
  const bundle = read('source/css/index.styl')
  assert.ok(bundle.indexOf("@import 'cartridge-tokens.css'") < bundle.indexOf("@import 'toybox-theme.css'"), 'the print rule follows the screen rule')

  // paper-stage.css loads after index.css, so its dark block outranks the reset above: the paper appearance (the
  // theme default) resets its own tokens, plus the paper ones that reset overrides (the shadows), in its print block.
  const paper = read('source/css/paper-stage.css')
  const paperPrint = paper.slice(paper.indexOf('@media print {'))
  const paperLight = declarations(paper, '\nbody.toybox-paper')
  const paperDark = declarations(paper, "[data-theme='dark'] body.toybox-paper")
  const paperPrinted = declarations(paperPrint, "[data-theme='dark'] body.toybox-paper")
  const paperNames = [...new Set([...Object.keys(paperDark), ...Object.keys(dark).filter(name => name in paperLight)])]
  assert.deepEqual(Object.keys(paperPrinted).sort(), paperNames.sort(), 'every dark paper token is reset for paper')
  for (const name of paperNames) assert.equal(paperPrinted[name], paperLight[name] || light[name], name + ' must mirror its light value')
})

const renderConfigScript = compile('layout/includes/head/config.pug')
const { helpers: runtimeHelpers } = loadHexo('scripts/helpers/runtime-config.js')

function configTheme (extra) {
  return Object.assign({
    local_search: { enable: true, preload: true, top_n_per_article: 1 },
    toybox: { settings: { locale: { default: 'en' } } },
    fancybox: true,
    asset: { fancybox: 'https://cdn.example/fancybox.js', fancybox_css: 'https://cdn.example/fancybox.css' },
    post_meta: { page: { date_format: 'date' }, post: { date_format: 'relative' } },
    lazyload: { enable: true },
    anchor: { auto_update: false },
    photofigcaption: false,
    toc: { scroll_percent: true },
    rightside_scroll_percent: false,
    highlight_copy: true,
    highlight_lang: true,
    highlight_height_limit: false,
    highlight_shrink: false
  }, extra)
}

// head/config.pug with the theme's real helpers; returns the inline script and the context it ran in.
function runConfigScript ({ theme = configTheme(), config = { root: '/', search: { path: 'search.json' } }, page = {}, text = key => key, title = '' } = {}) {
  const context = { theme, config, page }
  const html = renderConfigScript({
    theme,
    config,
    page,
    pageTitle: title,
    showToc: true,
    is_post: () => false,
    _p: text,
    toybox_asset: value => value,
    toybox_highlighter: () => runtimeHelpers.toybox_highlighter.call(context),
    toybox_locale: () => runtimeHelpers.toybox_locale.call(context)
  })
  const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'))
  const sandbox = { window: {} }
  vm.runInNewContext(script, sandbox)
  return { html, sandbox, config: sandbox.window.GLOBAL_CONFIG }
}

test('inline GLOBAL_CONFIG survives quotes, backslashes and closing script tags', () => {
  const hostile = 'It\'s "quoted" \\ </script><script>alert(1)</script>'
  const { html, sandbox: context, config } = runConfigScript({
    config: { root: '/blog/', search: { path: 'search.json' }, highlight: { enable: true } },
    text: () => hostile,
    title: hostile
  })

  assert.equal((html.match(/<\/script>/g) || []).length, 1)
  assert.equal(config.root, '/blog/')
  assert.equal(config.copy.success, hostile)
  assert.equal(config.dateSuffix.month, hostile)
  assert.equal(config.localSearch.languages.hits_empty, hostile)
  assert.equal(config.toybox.locale, 'en')
  assert.deepEqual({ ...config.lightbox }, { css: 'https://cdn.example/fancybox.css', js: 'https://cdn.example/fancybox.js' })
  assert.equal(config.highlight.plugin, 'highlightjs')
  for (const key of ['Snackbar', 'copyright', 'noticeOutdate', 'runtime', 'source', 'autoDarkmode']) assert.equal(key in config, false, key)
  assert.deepEqual({ ...context.GLOBAL_CONFIG_SITE }, { title: hostile, isPost: false, isHighlightShrink: false, isToc: true })
})

test('the code-block toolbar follows syntax_highlighter on Hexo 7+ and the enable switches before it', () => {
  const plugin = config => {
    const { highlight } = runConfigScript({ config: Object.assign({ root: '/', search: { path: 'search.json' } }, config) }).config
    return highlight ? highlight.plugin : null
  }
  // Hexo 5/6
  assert.equal(plugin({ highlight: { enable: true, line_number: true }, prismjs: { enable: false } }), 'highlightjs')
  assert.equal(plugin({ highlight: { enable: false }, prismjs: { enable: true } }), 'prismjs')
  assert.equal(plugin({ highlight: { enable: true }, prismjs: { enable: true } }), 'highlightjs')
  assert.equal(plugin({ highlight: { enable: false }, prismjs: { enable: false } }), null)
  // Hexo 7+: always defines syntax_highlighter and ignores leftover enable switches
  assert.equal(plugin({ syntax_highlighter: 'highlight.js', highlight: { line_number: true }, prismjs: {} }), 'highlightjs')
  assert.equal(plugin({ syntax_highlighter: 'prismjs', highlight: { enable: true }, prismjs: { line_number: true } }), 'prismjs')
  assert.equal(plugin({ syntax_highlighter: '', highlight: { enable: true } }), null)
  assert.equal(plugin({ syntax_highlighter: null, prismjs: { enable: true } }), null)
  assert.equal(plugin({}), null)
})

test('local search without hexo-generator-searchdb still renders pages and warns once per run', () => {
  let rendered
  assert.doesNotThrow(() => { rendered = runConfigScript({ config: { root: '/blog/' } }).config })
  assert.equal(rendered.localSearch.path, '/blog/search.json')
  const cdn = runConfigScript({ theme: configTheme({ local_search: { enable: true, CDN: 'https://cdn.example/search.xml' } }), config: { root: '/' } })
  assert.equal(cdn.config.localSearch.path, 'https://cdn.example/search.xml')

  const warnings = (theme, config) => {
    const messages = []
    const { filters } = loadHexo('scripts/events/local-search.js', { theme: { config: theme }, config, log: { warn: message => messages.push(message) } })
    filters.before_generate()
    filters.before_generate()
    return messages
  }
  const missing = warnings({ local_search: { enable: true } }, {})
  assert.equal(missing.length, 1)
  assert.match(missing[0], /hexo-generator-searchdb/)
  assert.deepEqual(warnings({ local_search: { enable: true } }, { search: { path: 'search.json' } }), [])
  assert.deepEqual(warnings({ local_search: { enable: true, CDN: 'https://cdn.example/search.xml' } }, {}), [])
  assert.deepEqual(warnings({ local_search: { enable: false } }, {}), [])
})

test('the runtime UI language defaults to the site language unless the theme sets one', () => {
  const locale = (language, configured, page = {}) => runConfigScript({
    theme: configTheme({ toybox: { settings: { locale: { default: configured } } } }),
    config: { root: '/', search: { path: 'search.json' }, language },
    page
  }).config.toybox.locale

  assert.equal(locale('en'), 'en')
  assert.equal(locale('en-US'), 'en')
  assert.equal(locale(['en', 'zh-CN']), 'en')
  assert.equal(locale('zh-CN'), 'zh-CN')
  assert.equal(locale('zh'), 'zh-CN')
  assert.equal(locale('zh-TW'), 'zh-TW')
  assert.equal(locale('zh-HK'), 'zh-TW')
  assert.equal(locale(['ja', 'zh-Hant']), 'zh-TW', 'the first site language with a dictionary')
  assert.equal(locale('ja'), 'en', 'languages without a dictionary get English, like server strings')
  assert.equal(locale(undefined), 'en')
  assert.equal(locale('en', undefined, { lang: 'zh-TW' }), 'zh-TW', 'the page language comes first')
  assert.equal(locale('en', 'zh-CN'), 'zh-CN', 'an explicit default wins')
  assert.equal(locale('en', 'zh_tw'), 'zh-TW')
  assert.equal(locale('zh-CN', 'fr'), 'zh-CN', 'an unusable default falls back to the site language')
})

test('theme scripts load in dependency order, third-party scripts never block init, home-only scripts stay on home', () => {
  const render = compile('layout/includes/additional-js.pug')
  const page = home => render({
    theme: {
      asset: { utils: '/js/utils.js', main: '/js/main.js', busuanzi: '//busuanzi.example/b.js' },
      lazyload: { enable: true },
      busuanzi: {},
      local_search: { enable: false }
    },
    toybox_asset: value => value,
    is_home: () => home,
    is_post: () => !home,
    toyboxCollectionView: false
  })

  const homeHtml = page(true)
  const postHtml = page(false)
  // The article share widget is included by post.pug, after the article.
  const shareHtml = compile('layout/includes/third-party/share/share-js.pug')({
    page: {},
    theme: { avatar: { img: '/img/avatar.png' }, sharejs: { sites: 'qq' }, asset: { sharejs_css: 'https://cdn.example/share.css', sharejs: 'https://cdn.example/share.js' } },
    full_url_for: value => 'https://example.com' + value,
    toybox_asset: value => value
  })
  const shareScript = shareHtml.match(/<script async(?:="async")? src="https:\/\/cdn\.example\/share\.js" onload="([^"]*)"><\/script>/)
  assert.ok(shareScript, shareHtml)
  // Run late, share.js would wait for window load: the buttons are built as soon as it runs.
  const onload = shareScript[1].replace(/&amp;/g, '&')
  const built = []
  const loaded = { socialShare: selector => built.push(selector) }
  loaded.window = loaded
  vm.runInNewContext(onload, loaded)
  assert.deepEqual(built, ['.social-share'])
  // A share script that failed to define socialShare leaves the page alone.
  const failed = {}
  failed.window = failed
  assert.doesNotThrow(() => vm.runInNewContext(onload, failed))
  // Settings before the reading save, the save before the sprites, the sprites before the controls.
  assert.match(homeHtml, /\/js\/utils\.js[\s\S]*\/js\/main\.js[\s\S]*toybox-settings\.js[\s\S]*toybox-save\.js[\s\S]*pixel-particles\.js[\s\S]*pixel-anim-toggle\.js/)
  assert.match(homeHtml, /\/js\/cartridge-tilt\.js/)
  assert.doesNotMatch(postHtml, /cartridge-tilt/)
  for (const html of [homeHtml, postHtml, shareHtml]) {
    assert.doesNotMatch(html, /fancybox|lazyload|pixel-sprite-assets|typed|subtitle/i)
    // DOMContentLoaded, where theme init runs, waits for sync and defer scripts: no CDN script may be either.
    const external = html.match(/<script\b[^>]*\ssrc="(?:https?:)?\/\/[^>]*>/g) || []
    external.forEach(tag => assert.match(tag, /\sasync\b/, tag))
    assert.doesNotMatch(html, /\sdefer\b/)
  }
})

test('busuanzi loads only on articles that show page views, and a missing count stops spinning', () => {
  const locals = (post, busuanzi) => ({
    theme: { asset: { utils: '/js/utils.js', main: '/js/main.js', busuanzi: '//busuanzi.example/b.js' }, busuanzi, local_search: { enable: false } },
    toybox_asset: value => value,
    is_home: () => !post,
    is_post: () => post,
    toyboxCollectionView: false
  })
  const scripts = compile('layout/includes/additional-js.pug')
  const preconnect = compile('layout/includes/head/preconnect.pug')
  const all = { site_uv: true, site_pv: true, page_pv: true }
  // No template renders the site counters, so they no longer pull busuanzi into every page.
  for (const options of [locals(false, all), locals(true, { site_uv: true, site_pv: true })]) {
    assert.doesNotMatch(scripts(options), /busuanzi|toyboxPagePvFallback/)
    assert.doesNotMatch(preconnect(options), /busuanzi/)
  }
  assert.match(preconnect(locals(true, all)), /<link rel="preconnect" href="https:\/\/busuanzi\.ibruce\.info"\/?>/)
  const post = scripts(locals(true, all))
  assert.match(post, /<script async(="async")? src="\/\/busuanzi\.example\/b\.js" onerror="toyboxPagePvFallback\(\)"><\/script>/)

  // The JSONP may never call back: '--' after 8s or on error, but never over a count that arrived.
  const fallback = post.split('<script>').map(part => part.split('</script>')[0]).find(code => code.includes('function toyboxPagePvFallback'))
  const value = { textContent: '' }
  const timers = []
  const context = { document: { getElementById: id => id === 'busuanzi_value_page_pv' ? value : null }, setTimeout: (callback, delay) => timers.push({ callback, delay }) }
  vm.runInNewContext(fallback, context)
  assert.deepEqual(timers.map(timer => timer.delay), [8000])
  assert.equal(value.textContent, '')
  timers[0].callback()
  assert.equal(value.textContent, '--')
  value.textContent = '1024'
  context.toyboxPagePvFallback()
  assert.equal(value.textContent, '1024')
  context.document.getElementById = () => null
  assert.doesNotThrow(() => context.toyboxPagePvFallback())
})
