'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { classList, evaluate, eventTarget, read, section } = require('./helpers')

const ANIM = 'source/js/pixel-anim-toggle.js'
const ORIGIN = 'https://blog.test'

function styles() {
  const values = new Map()
  return { values, setProperty: (name, value) => values.set(name, value), removeProperty: name => values.delete(name) }
}

// A card's title link, with an element inside it to click on. Cards without an image cover have none to name.
function titleLink(path, cover) {
  const card = { querySelector: selector => selector === '.post_cover img.post-bg' ? cover : null }
  const link = { href: ORIGIN + path, target: '', closest: selector => selector === 'a[href]' ? link : selector === '.recent-post-item' ? card : null }
  link.child = { closest: selector => link.closest(selector) }
  return link
}

// The view-transition hooks of pixel-anim-toggle.js on a page whose body has the `view` class.
function page(options = {}) {
  const view = options.view || 'toybox-home'
  const covers = [{ style: styles() }, { style: styles() }]
  const links = [titleLink('/2024/01/02/first/', covers[0]), titleLink('/2024/02/03/second/', covers[1]), titleLink('/2024/03/04/colour/', null)]
  const sleeve = { style: styles() }
  const document = eventTarget({
    body: { classList: classList(['toybox-theme', view]) },
    querySelectorAll: selector => selector === '#recent-posts .toybox-card-track > .recent-post-item a.article-title' ? links : [],
    querySelector: selector => selector === '#post-info .pixel-article-sleeve-art' ? sleeve : null
  })
  const window = eventTarget(options.supported === false ? {} : { onpageswap: null })
  const motion = { off: false }
  const context = { document, window, location: { href: ORIGIN + '/' }, URL, readAnimationOff: () => motion.off }
  const normPath = read(ANIM).match(/ {2}function normPath\(p\) \{[\s\S]*?\n {2}\}\n/)[0]
  evaluate(normPath + section(ANIM, '  // Cross-document view transitions', '  function enhancePixelUi()'), context, 'undefined')
  return {
    covers,
    links,
    sleeve,
    document,
    window,
    motion,
    names: () => covers.map(cover => cover.style.values.get('view-transition-name') || ''),
    swap(destination, viewTransition = { skipped: 0, ready: Promise.resolve(), skipTransition() { this.skipped++ } }, navigationType = 'push') {
      window.emit('pageswap', { viewTransition, activation: destination ? { navigationType, entry: { url: ORIGIN + destination } } : null })
      return viewTransition
    },
    click: (target, init = {}) => document.emit('click', Object.assign({ target, button: 0, defaultPrevented: false }, init))
  }
}

test('opening a cartridge names its cover, and only its cover, for the transition into the post', () => {
  const home = page()
  const transition = home.swap('/2024/02/03/second/')
  assert.equal(transition.skipped, 0)
  assert.deepEqual(home.names(), ['', 'toybox-cover'])
  // Another spelling of the same page still finds the cartridge.
  home.swap('/2024/01/02/first/index.html')
  assert.deepEqual(home.names(), ['toybox-cover', ''])
  home.swap('/2024/01/02/first/', undefined, 'replace')
  assert.deepEqual(home.names(), ['toybox-cover', ''])
})

test('a cover never flies to a sleeve that may be off screen: history steps, reloads and #fragments', () => {
  const home = page()
  for (const [destination, type] of [['/2024/01/02/first/', 'traverse'], ['/2024/01/02/first/', 'reload'], ['/2024/02/03/second/#post-comment', 'push'], ['/2024/02/03/second/#toybox-resume', 'push']]) {
    const transition = home.swap(destination, undefined, type)
    assert.equal(transition.skipped, 0, `${type} ${destination}`)
    assert.deepEqual(home.names(), ['', ''], `${type} ${destination}`)
  }
  // A prior click must not animate a redirected fragment.
  home.click(home.links[0].child)
  home.swap('/2024/01/02/first/#post-comment')
  assert.deepEqual(home.names(), ['', ''])
  // Nor through the clicked link standing in for a missing destination.
  home.click(titleLink('/2024/02/03/second/#post-comment', home.covers[1]).child)
  home.swap(null)
  assert.deepEqual(home.names(), ['', ''])
})

test('the name lasts one swap and is dropped when the page comes back from the back/forward cache', () => {
  const home = page()
  home.swap('/2024/02/03/second/')
  home.window.emit('pageshow', { persisted: true })
  assert.deepEqual(home.names(), ['', ''])
  home.swap('/2024/01/02/first/')
  assert.deepEqual(home.names(), ['toybox-cover', ''])
  home.swap('/page/2/')
  assert.deepEqual(home.names(), ['', ''])
  // A cartridge with a colour cover has no image to carry over.
  home.swap('/2024/03/04/colour/')
  assert.deepEqual(home.names(), ['', ''])
})

test('the theme motion switch skips the transition, and swaps without one are left alone', () => {
  const home = page()
  home.motion.off = true
  const transition = home.swap('/2024/02/03/second/')
  assert.equal(transition.skipped, 1)
  assert.deepEqual(home.names(), ['', ''])

  home.motion.off = false
  home.swap('/2024/02/03/second/', null)
  assert.deepEqual(home.names(), ['', ''])
})

test('skipping the transition for the motion switch leaves no uncaught AbortError behind', async () => {
  const unhandled = []
  const record = reason => unhandled.push(reason)
  process.on('unhandledRejection', record)
  try {
    for (const view of ['toybox-home', 'toybox-post', 'toybox-collection']) {
      const current = page({ view })
      current.motion.off = true
      // As in the browser, skipTransition() rejects the transition's ready promise with an AbortError.
      let reject
      const ready = new Promise((resolve, fail) => { reject = fail })
      const transition = current.swap('/2024/02/03/second/', { skipped: 0, ready, skipTransition() { this.skipped++; reject(new DOMException('Transition was skipped', 'AbortError')) } })
      assert.equal(transition.skipped, 1)
    }
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(unhandled, [])
  } finally {
    process.off('unhandledRejection', record)
  }
})

test('a post leaves without flying its sleeve, and other views name nothing', () => {
  const post = page({ view: 'toybox-post' })
  post.swap('/2024/02/03/second/')
  assert.equal(post.sleeve.style.values.get('view-transition-name'), 'none')
  assert.deepEqual(post.names(), ['', ''])
  post.window.emit('pageshow', { persisted: true })
  assert.equal(post.sleeve.style.values.size, 0)

  const archive = page({ view: 'toybox-collection' })
  archive.click(archive.links[1].child)
  archive.swap('/2024/02/03/second/')
  assert.deepEqual(archive.names(), ['', ''])
  assert.equal(archive.sleeve.style.values.size, 0)
})

test('without a destination on pageswap, the last plain click on a link in this tab stands in', () => {
  const home = page()
  for (const init of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }]) {
    home.click(home.links[0].child, init)
  }
  home.click(Object.assign(titleLink('/2024/01/02/first/', home.covers[0]), { target: '_blank' }))
  home.swap(null)
  assert.deepEqual(home.names(), ['', ''])

  home.click(home.links[1].child)
  // The first load's pageshow, when a visitor clicks before the page has finished loading.
  home.window.emit('pageshow', { persisted: false })
  home.swap(null)
  assert.deepEqual(home.names(), ['', 'toybox-cover'])

  // A page restored from the cache forgets the click it left by.
  home.window.emit('pageshow', { persisted: true })
  home.swap(null)
  assert.deepEqual(home.names(), ['', ''])
})

test('a redirect that changes the address still flies the clicked cover, but history steps do not use old clicks', () => {
  const home = page()
  home.click(home.links[1].child)
  home.swap('/posts/second')
  assert.deepEqual(home.names(), ['', 'toybox-cover'])
  home.swap('/posts/second', undefined, 'traverse')
  assert.deepEqual(home.names(), ['', ''])
})

test('browsers without cross-document view transitions get no hooks and simply navigate', () => {
  const home = page({ supported: false })
  assert.equal(home.window.events.size, 0)
  assert.equal(home.document.events.size, 0)
})

test('cross-document transitions apply only without reduced motion and run on the motion scale', () => {
  const css = read('source/css/cartridge-tokens.css')
  const start = css.indexOf('@media (prefers-reduced-motion: no-preference) {\n  @view-transition { navigation: auto; }')
  assert.ok(start > 0)
  assert.equal(css.match(/@view-transition/g).length, 1)
  const block = css.slice(start, css.indexOf('\n}\n', start))
  // The post's sleeve carries the name the home rack gives the opened cartridge's cover.
  assert.match(block, /body\.toybox-post #post-info \.pixel-article-sleeve-art \{ view-transition-name: toybox-cover; \}/)
  assert.match(read(ANIM), /nameCover\(cover, 'toybox-cover'\)/)
  // Both snapshots fill the morphing box and are clipped to it, whatever their aspect ratios.
  assert.match(block, /::view-transition-old\(toybox-cover\), ::view-transition-new\(toybox-cover\) \{ height: 100%; overflow: clip; object-fit: cover; \}/)
  const durations = block.match(/animation-duration: [^;]+/g)
  assert.equal(durations.length, 3)
  durations.forEach(duration => assert.match(duration, /^animation-duration: var\(--motion-(fast|slow)\)$/))
})
