'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { classList, clock, evaluate, eventTarget, section } = require('./helpers')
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
  const width = card => card.classList.contains('toybox-featured') ? 290 : 200
  cards.forEach(card => {
    Object.defineProperty(card, 'offsetWidth', { get: () => width(card) })
    Object.defineProperty(card, 'offsetLeft', { get: () => 12 + cards.slice(0, card.index).reduce((sum, other) => sum + width(other) + 18, 0) })
  })
  const viewport = eventTarget({
    clientWidth: viewportWidth,
    scrollLeft: 0,
    scrollTo (options) { scrolls.push(options); this.scrollLeft = options.left }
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
  return { cards, buttons, viewport, scrolls, time, document, window, previous, next, featured, key, context }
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
