'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { classList, clock, evaluate, eventTarget, read, section } = require('./helpers')
const ANIM = 'source/js/pixel-anim-toggle.js'

// A rack of `count` cartridges laid out like home-toybox.css at <=1180px: 12px track padding, 18px gaps,
// 200px cartridges and one 290px selection. Layout follows the classes, without transitions.
function rack({ count = 5, viewportWidth = 600, transition = '0.32s', now = () => 0, scrollend = false, lightsWidth = 0 } = {}) {
  const time = clock()
  const scrolls = []
  const cards = Array.from({ length: count }, (_, index) => {
    const card = {
      index,
      classList: classList(index === 0 ? ['toybox-featured'] : ['toybox-cartridge-card']),
      dataset: { toyboxNumber: String(index + 1) },
      attributes: {},
      setAttribute (key, value) { this.attributes[key] = value },
      removeAttribute (key) { delete this.attributes[key] },
      querySelector: () => ({ textContent: 'Post ' + index }),
      querySelectorAll: () => []
    }
    return card
  })
  // `midway` stands in for a running size transition: those cards report the given widths instead.
  const midway = new Map()
  const width = card => midway.has(card.index) ? midway.get(card.index) : card.classList.contains('toybox-featured') ? 290 : 200
  cards.forEach(card => {
    Object.defineProperty(card, 'offsetWidth', { get: () => width(card) })
    Object.defineProperty(card, 'offsetLeft', { get: () => 12 + cards.slice(0, card.index).reduce((sum, other) => sum + width(other) + 18, 0) })
  })
  const viewport = eventTarget({
    clientWidth: viewportWidth,
    scrollLeft: 0,
    scrollTo ({ left, behavior }) { scrolls.push({ left, behavior }); this.scrollLeft = left }
  })
  Object.defineProperty(viewport, 'scrollWidth', { get: () => Math.max(viewportWidth, cards.reduce((sum, card) => sum + width(card) + 18, 24 - 18)) })
  // Lights are 44px slots after 3px of padding; `lightsWidth` narrower than them all makes the lights scroll.
  const buttons = Array.from({ length: count }, (_, index) => eventTarget({ classList: classList(), setAttribute () {}, offsetLeft: 3 + index * 44, offsetWidth: 44 }))
  const lights = lightsWidth ? { clientWidth: lightsWidth, scrollWidth: 6 + count * 44, scrollLeft: 0 } : null
  const previous = eventTarget({})
  const next = eventTarget({})
  const deck = {
    isConnected: true,
    querySelector: selector => ({ '[data-toybox-direction="previous"]': previous, '[data-toybox-direction="next"]': next, '.toybox-selector-lights': lights })[selector] || null,
    querySelectorAll: () => buttons
  }
  const document = eventTarget({ querySelectorAll: () => [] })
  const window = eventTarget({
    innerWidth: 1000,
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ transitionDuration: transition, transitionDelay: '0s' }),
    ...(scrollend ? { onscrollend: null } : {}),
    ...time.globals
  })
  const context = { window, document, toyboxCarouselCleanup: null, Date: { now } }
  const code = section(ANIM, '  function bindToyboxText(', '  // Gamepad "B"')
  evaluate(code, context, 'setupToyboxCarousel')({}, deck, viewport, { children: cards }, cards)
  time.frame()
  scrolls.length = 0
  const featured = () => cards.findIndex(card => card.classList.contains('toybox-featured'))
  const key = (key, extra = {}) => document.emit('keydown', { key, preventDefault () {}, ...extra })
  return { cards, buttons, lights, viewport, scrolls, time, document, window, previous, next, featured, key, context, midway }
}

test('rapid rack input is never dropped while a switch is still settling', () => {
  const shelf = rack()
  shelf.next.emit('click')
  shelf.next.emit('click')
  shelf.next.emit('click')
  assert.equal(shelf.featured(), 3)
  shelf.buttons[1].emit('click')
  assert.equal(shelf.featured(), 1)
  shelf.key('ArrowLeft')
  assert.equal(shelf.featured(), 0)
})

test('only the selected cartridge carries the selection class, added without a forced reflow', () => {
  const shelf = rack()
  assert.equal(shelf.cards.some(card => card.classList.contains('is-toybox-selected')), false)
  shelf.next.emit('click')
  shelf.next.emit('click')
  assert.deepEqual(shelf.cards.map(card => card.classList.contains('is-toybox-selected')), [false, false, true, false, false])
})

test('a held arrow key steps at most every 120ms', () => {
  let now = 1000
  const shelf = rack({ now: () => now })
  shelf.key('ArrowRight')
  now += 40
  shelf.key('ArrowRight', { repeat: true })
  assert.equal(shelf.featured(), 1)
  now += 90
  shelf.key('ArrowRight', { repeat: true })
  assert.equal(shelf.featured(), 2)
  now += 10
  shelf.key('ArrowRight')
  assert.equal(shelf.featured(), 3)
})

test('the settle re-centring waits exactly as long as the card transition', () => {
  for (const [transition, delay] of [['0.1s, 320ms', 320], ['0s', 0]]) {
    const shelf = rack({ transition })
    shelf.next.emit('click')
    assert.deepEqual([...shelf.time.timers.values()].map(timer => timer.delay), [delay], transition)
  }
})

test('a switch scrolls straight to where the new selection will be centred once it has grown', () => {
  const shelf = rack()
  shelf.next.emit('click')
  // Card 1 ends up at 12 + 218 = 230px and 290px wide in a 600px rack: 230 - (600 - 290) / 2.
  assert.deepEqual(shelf.scrolls, [{ left: 75, behavior: 'smooth' }])
  // Mid-transition widths do not move the target of the next switch.
  shelf.midway.set(0, 245).set(1, 245)
  shelf.next.emit('click')
  assert.deepEqual(shelf.scrolls[1], { left: 293, behavior: 'smooth' })
  shelf.midway.clear()
  shelf.time.advance(320)
  assert.equal(shelf.scrolls.length, 2, 'the settled rack is already centred')
})

test('the centring stays inside the scrollable range', () => {
  const shelf = rack()
  shelf.buttons[4].emit('click')
  assert.deepEqual(shelf.scrolls, [{ left: 586, behavior: 'smooth' }])
  shelf.buttons[0].emit('click')
  assert.deepEqual(shelf.scrolls[1], { left: 0, behavior: 'smooth' })
})

test('a switch animates every size the selection changes, and titles keep one size', () => {
  const css = read('source/css/home-toybox.css')
  const tilt = read('source/css/cartridge-tilt.css')
  const sizes = /flex-grow var\(--motion-slow\) var\(--ease-out\), flex-basis var\(--motion-slow\) var\(--ease-out\), height var\(--motion-slow\) var\(--ease-out\)/
  assert.match(css.match(/body\.toybox-home #recent-posts \.recent-post-item \{[^}]*\}/)[0], sizes)
  assert.match(tilt, sizes)
  assert.match(css.match(/body\.toybox-home \.recent-post-item \.post_cover \{[^}]*\}/)[0], /transition: flex-basis var\(--motion-slow\) var\(--ease-out\), height var\(--motion-slow\)/)
  assert.doesNotMatch(css, /toybox-featured \.article-title \{[^}]*(font-size|line-height)/)
  assert.match(css, /#recent-posts \.article-title \{[^}]*transition: color var\(--motion-fast\); \}/)
  assert.match(css, /\.is-toybox-selected \.content, [^{]*\.is-toybox-selected \.toybox-open-button \{ animation: toybox-detail-in var\(--motion-base\)/)
})

test('an address bar resize keeps the visitor in place; a new rack width re-centres once per frame', () => {
  const shelf = rack()
  shelf.next.emit('click')
  shelf.time.advance(320)
  shelf.scrolls.length = 0
  shelf.viewport.scrollLeft = 400
  shelf.window.emit('resize')
  shelf.time.frame()
  assert.deepEqual(shelf.scrolls, [])
  shelf.viewport.clientWidth = 500
  shelf.window.emit('resize')
  shelf.window.emit('resize')
  assert.equal(shelf.time.frames.size, 1)
  shelf.time.frame()
  // Card 1 sits at 230px and is 290px wide; a 500px rack centres it at 230 - (500 - 290) / 2.
  assert.deepEqual(shelf.scrolls, [{ left: 125, behavior: 'auto' }])
})

test('the cartridge a visitor scrolls the rack to becomes the selection', () => {
  const shelf = rack({ scrollend: true })
  shelf.viewport.emit('pointerdown')
  // Between the resting positions of card 1 (75px) and card 2 (293px), nearer card 2.
  shelf.viewport.scrollLeft = 300
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 2)
  assert.deepEqual(shelf.scrolls, [{ left: 293, behavior: 'smooth' }])
  // The rack's own scroll ending, during the switch or after it, changes nothing.
  shelf.viewport.emit('scrollend')
  shelf.time.advance(320)
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 2)
  assert.equal(shelf.scrolls.length, 1)
})

test('scrolls made by the rack itself never pick a cartridge, even when they end away from it', () => {
  const shelf = rack({ scrollend: true })
  shelf.next.emit('click')
  shelf.viewport.emit('scrollend')
  shelf.viewport.scrollLeft = 500
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 1, 'a scroll ending while the switch settles belongs to the switch')
  shelf.time.advance(320)
  assert.deepEqual(shelf.scrolls[1], { left: 75, behavior: 'smooth' })
})

test('scrolling the rack by hand drops the pending re-centring', () => {
  const shelf = rack({ scrollend: true })
  shelf.next.emit('click')
  shelf.viewport.emit('wheel', { deltaY: 40 })
  assert.equal(shelf.time.timers.size, 1, 'a vertical wheel scrolls the page, not the rack')
  shelf.viewport.emit('wheel', { deltaX: 40 })
  shelf.viewport.scrollLeft = 400
  shelf.time.advance(320)
  assert.equal(shelf.scrolls.length, 1, 'the rack is not pulled back to card 1')
  shelf.viewport.emit('scrollend')
  // 400px is 107px from card 2's resting position (293px) and 111px from card 3's (511px).
  assert.equal(shelf.featured(), 2)
})

test('at either end of the rack the cartridge at that end wins over others resting there too', () => {
  // In a 1000px rack, cards 0 and 1 both rest at 0 and cards 3 and 4 at the far end (186px).
  const shelf = rack({ viewportWidth: 1000, scrollend: true })
  shelf.viewport.emit('wheel', { deltaX: 40 })
  shelf.viewport.scrollLeft = 186
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 4)
  shelf.time.advance(320)
  shelf.viewport.emit('wheel', { deltaX: 40 })
  shelf.viewport.scrollLeft = 0
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 0)
  shelf.buttons[3].emit('click')
  shelf.time.advance(320)
  shelf.viewport.emit('wheel', { deltaX: 40 })
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 3, 'a selection already resting there stays')
})

test('scrolling that reveals keyboard focus leaves the selection alone', () => {
  const shelf = rack({ scrollend: true })
  let keyboard = true
  const link = { matches: selector => selector === ':focus-visible' && keyboard }
  shelf.document.activeElement = link
  shelf.viewport.contains = element => element === link
  shelf.viewport.scrollLeft = 511
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 0)
  keyboard = false
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 3)
})

test('without scrollend the rack settles 150ms after it stops, never under a finger', () => {
  const shelf = rack()
  shelf.viewport.emit('touchstart')
  shelf.viewport.emit('pointerdown')
  shelf.viewport.scrollLeft = 300
  shelf.viewport.emit('scroll')
  shelf.time.advance(150)
  assert.equal(shelf.featured(), 0, 'a finger resting on the rack keeps it unsettled')
  shelf.viewport.emit('touchend')
  shelf.time.advance(149)
  assert.equal(shelf.featured(), 0)
  shelf.time.advance(1)
  assert.equal(shelf.featured(), 2)
})

test('touch swipes scroll the rack natively, and cleanup removes every listener and pending frame', () => {
  const shelf = rack()
  assert.equal(shelf.viewport.events.has('pointerup'), false)
  shelf.window.emit('resize')
  shelf.context.toyboxCarouselCleanup()
  assert.equal(shelf.time.frames.size, 0)
  assert.equal(shelf.time.timers.size, 0)
  for (const [type, listeners] of shelf.viewport.events) assert.equal(listeners.length, 0, type)
  assert.equal(shelf.window.events.get('resize').length, 0)
  assert.equal(shelf.document.events.get('keydown').length, 0)
})

test('short screens get a slimmer header and a rack sized to fit below it, leaving the desktop rack alone', () => {
  const css = read('source/css/home-toybox.css')
  const short = css.slice(css.indexOf('@media (max-width: 1180px) and (max-height: 600px)'), css.indexOf('@media (max-width: 1180px) and (max-height: 440px)'))
  assert.match(short, /:not\(\.toybox-paper\) #page-header #nav \{ height: 64px; \}/)
  assert.match(short, /:not\(\.toybox-paper\) #page-header\.fixed \{ padding-top: 64px; \}/)
  assert.doesNotMatch(short, /nav-fixed/)
  assert.match(short, /--rack-height: clamp\(250px, calc\(100vh - 176px\), 520px\)/)
  assert.match(short, /@supports \(height: 1svh\) \{\s*[^}]*--rack-height: clamp\(250px, calc\(100svh - 176px\), 520px\)/)
  // The selection cursor sits 25px above a cartridge and must stay inside the scroller.
  assert.match(short, /padding-top: 26px;/)
  const landscape = css.slice(css.indexOf('@media (max-width: 1180px) and (max-height: 440px)'))
  assert.match(landscape, /\.toybox-featured \.content, [^{]*\.toybox-featured \.article-meta-wrap, [^{]*\.toybox-card-arrow \{ display: none; \}/)
  assert.match(css, /\.toybox-card-track \{ --rack-height: clamp\(480px, calc\(100svh - 400px\), 580px\);/)
})

test('enlarged system text squeezes the featured excerpt before the open button', () => {
  const css = read('source/css/home-toybox.css')
  assert.match(css, /#recent-posts \.toybox-featured \.content \{ display: -webkit-box; flex-shrink: 1; min-height: 0;/)
  assert.match(css, /body\.toybox-home \.toybox-open-button \{ display: none; flex-shrink: 0; margin-top: auto; \}/)
  assert.doesNotMatch(css, /text-size-adjust/)
})

test('a page of many cartridges keeps the current light in view and numbers slots past nine', () => {
  const shelf = rack({ count: 10, lightsWidth: 200 })
  shelf.buttons[7].emit('click')
  shelf.time.frame()
  // Slot 8 ends at 3 + 8 * 44 = 355px; the 200px lights scroll it to their right edge.
  assert.equal(shelf.lights.scrollLeft, 155)
  shelf.previous.emit('click')
  shelf.time.frame()
  assert.equal(shelf.lights.scrollLeft, 155, 'slot 7 is already in view')
  shelf.buttons[1].emit('click')
  shelf.time.frame()
  assert.equal(shelf.lights.scrollLeft, 47)
  const css = read('source/css/home-toybox.css')
  assert.match(css, /\.toybox-selector-lights \{ position: relative; min-width: 0; overflow-x: auto; scrollbar-width: none;/)
  assert.match(css, /\.toybox-selector-lights \.toybox-slot:focus-visible \{ outline-offset: -3px; \}/)
  assert.match(css, /counter-reset: toybox-slot; \}/)
  assert.match(css, /content: counter\(toybox-slot, decimal-leading-zero\) \/ '';/)
  assert.doesNotMatch(css, /attr\(data-toybox-number\)/)
})

test('cartridges keep a usable width on long pages and short pages sit centred', () => {
  const css = read('source/css/home-toybox.css')
  assert.match(css, /flex: 1 1 0; min-width: 150px;/)
  assert.match(css, /\.toybox-featured \{[^}]*flex-grow: 1\.45; min-width: 210px;/)
  assert.match(css, /height var\(--motion-slow\) var\(--ease-out\), min-width var\(--motion-slow\) var\(--ease-out\), box-shadow/)
  const tablet = css.slice(css.indexOf('@media (max-width: 1180px) {'))
  assert.match(tablet, /\.toybox-card-track \{ --rack-height: 550px; gap: 18px; justify-content: safe center; \}/)
  assert.match(tablet, /\.toybox-featured \{ flex-basis: 290px; flex-grow: 0; \}/)
  const tilt = read('source/css/cartridge-tilt.css')
  const list = tilt.match(/#recent-posts \.recent-post-item \{\s*transition: ([^;]+);/)[1].split(', ')
  const durations = tilt.match(/\.is-tilting \{[^}]*transition-duration: ([^;]+);/)[1].split(', ')
  assert.equal(durations.length, list.length)
})
