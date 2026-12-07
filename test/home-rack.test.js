'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { classList, clock, evaluate, eventTarget, read, section } = require('./helpers')
const ANIM = 'source/js/pixel-anim-toggle.js'

// A rack of `count` cartridges laid out like home-toybox.css at <=1180px: 12px track padding, 18px gaps,
// 200px cartridges and one 290px selection. Layout follows the classes, without transitions.
function rack({ count = 5, viewportWidth = 600, transition = '0.32s', now = () => 0 } = {}) {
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
  const buttons = Array.from({ length: count }, () => eventTarget({ classList: classList(), setAttribute () {} }))
  const previous = eventTarget({})
  const next = eventTarget({})
  const deck = {
    isConnected: true,
    querySelector: selector => ({ '[data-toybox-direction="previous"]': previous, '[data-toybox-direction="next"]': next })[selector] || null,
    querySelectorAll: () => buttons
  }
  const document = eventTarget({ querySelectorAll: () => [] })
  const window = eventTarget({
    innerWidth: 1000,
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ transitionDuration: transition, transitionDelay: '0s' }),
    ...time.globals
  })
  const context = { window, document, toyboxCarouselCleanup: null, Date: { now } }
  const code = section(ANIM, '  function bindToyboxText(', '  // Gamepad "B"')
  evaluate(code, context, 'setupToyboxCarousel')({}, deck, viewport, { children: cards }, cards)
  time.frame()
  scrolls.length = 0
  const featured = () => cards.findIndex(card => card.classList.contains('toybox-featured'))
  const key = (key, extra = {}) => document.emit('keydown', { key, preventDefault () {}, ...extra })
  return { cards, buttons, viewport, scrolls, time, document, window, previous, next, featured, key, context, midway }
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
