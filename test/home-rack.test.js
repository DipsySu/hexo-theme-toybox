'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { classList, clock, evaluate, eventTarget, read, section } = require('./helpers')
const ANIM = 'source/js/pixel-anim-toggle.js'

// A stylesheet's rules as { selector, body, media }, where media lists the enclosing at-rule preludes.
function cssRules (css) {
  const rules = []
  const open = []
  let text = ''
  for (const char of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (char === '{') {
      open.push(text.trim())
      text = ''
    } else if (char === '}') {
      const prelude = open.pop()
      if (!prelude.startsWith('@')) rules.push({ selector: prelude, body: text.trim(), media: open.slice() })
      text = ''
    } else {
      text += char
    }
  }
  return rules
}
const selectors = rule => rule.selector.split(',').map(selector => selector.trim())

// A compact rack with a wider selection, or an overlapping desktop hand with fixed-width cards.
function rack({ count = 5, viewportWidth = 600, transition = '0.32s', now = () => 0, scrollend = false, lightsWidth = 0, motionOff = false, systemReduced = false, desktopHand = false, paper = false, settings } = {}) {
  const time = clock()
  const scrolls = []
  const cards = Array.from({ length: count }, (_, index) => {
    const card = {
      index,
      hand: {},
      style: {
        setProperty (name, value) {
          if (value === '') delete card.hand[name]
          else card.hand[name] = Number.isFinite(Number(value)) ? Number(value) : value
        }
      },
      classList: classList(index === 0 ? ['toybox-featured'] : ['toybox-cartridge-card']),
      dataset: { toyboxNumber: String(index + 1) },
      attributes: {},
      setAttribute (key, value) { this.attributes[key] = value },
      removeAttribute (key) { delete this.attributes[key] },
      querySelector: selector => selector === '.article-title' ? { textContent: 'Post ' + index } : null,
      readingLinks: [{}, {}],
      querySelectorAll: selector => selector === '.toybox-open-button, .toybox-card-arrow' ? card.readingLinks : [],
      getBoundingClientRect () {
        const left = card.offsetLeft
        const width = card.offsetWidth
        return { left, right: left + width, top: 0, bottom: 420, width, height: 420 }
      }
    }
    return card
  })
  // `midway` stands in for a running size transition: those cards report the given widths instead.
  const midway = new Map()
  const hand = desktopHand && !paper
  const padding = hand ? 26 : 12
  const gap = hand ? -100 : 18
  function width(card) {
    if (hand) return 280
    if (midway.has(card.index)) return midway.get(card.index)
    return card.classList.contains('toybox-featured') ? 290 : 200
  }
  cards.forEach(card => {
    Object.defineProperty(card, 'offsetWidth', { get: () => width(card) })
    Object.defineProperty(card, 'offsetLeft', { get: () => padding + cards.slice(0, card.index).reduce((sum, other) => sum + width(other) + gap, 0) })
  })
  const viewport = eventTarget({
    clientWidth: viewportWidth,
    scrollLeft: 0,
    scrollTo ({ left, behavior }) { scrolls.push({ left, behavior }); this.scrollLeft = left }
  })
  Object.defineProperty(viewport, 'scrollWidth', { get: () => Math.max(viewport.clientWidth, cards.reduce((sum, card) => sum + width(card) + gap, 2 * padding - gap)) })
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
  const document = eventTarget({ body: { classList: classList(paper ? ['toybox-paper'] : []) }, querySelectorAll: () => [] })
  const window = eventTarget({
    innerWidth: 1000,
    ToyboxSettings: settings,
    CSS: { registerProperty () {} },
    matchMedia: query => ({ matches: desktopHand && query === '(min-width: 1024px) and (hover: hover) and (pointer: fine)' }),
    getComputedStyle: card => ({ transitionDuration: transition, transitionDelay: '0s', scale: card?.hand?.['--hand-depth'] ? '.98' : '1', rotate: '0deg', getPropertyValue: () => '-20px' }),
    ...(scrollend ? { onscrollend: null } : {}),
    ...time.globals
  })
  let off = motionOff
  const stage = { classList: classList() }
  const context = { window, document, toyboxCarouselCleanup: null, ANIMATION_KEY: 'pixelAnim', readAnimationOff: () => off, systemReducesMotion: () => systemReduced, Date: { now } }
  const code = section(ANIM, '  function bindToyboxText(', '  // Gamepad "B"')
  evaluate(code, context, 'setupToyboxCarousel')(stage, deck, viewport, { children: cards }, cards)
  time.frame()
  scrolls.length = 0
  const featured = () => cards.findIndex(card => card.classList.contains('toybox-featured'))
  const key = (key, extra = {}) => document.emit('keydown', { key, preventDefault () {}, ...extra })
  return { cards, buttons, lights, viewport, scrolls, time, document, window, previous, next, featured, key, context, midway, stage, setMotion: value => { off = value } }
}

// The clicked surface may be nested inside an article link or an independent metadata link.
function handTarget(card, selector, linkOptions = {}) {
  const anchor = selector && {
    matches: group => group.split(', ').includes(selector),
    hasAttribute: name => name === 'download' && linkOptions.download,
    target: linkOptions.target || ''
  }
  return { closest: query => query === '.recent-post-item' ? card : anchor }
}

function handClick(shelf, card, selector, modifiers, options) {
  const target = handTarget(card, selector, options)
  const event = { target, button: 0, detail: 1, pointerType: 'mouse', preventDefault() { this.defaultPrevented = true }, ...modifiers }
  shelf.viewport.emit('click', event)
  return Boolean(event.defaultPrevented)
}

test('a plain pointer click brings an idle desktop cartridge forward before following its article link', () => {
  const shelf = rack({ desktopHand: true, count: 6 })
  for (const [index, target] of [[4, '.post_cover a'], [1, '.article-title'], [2, '.toybox-card-arrow'], [3, null]]) {
    assert.equal(handClick(shelf, shelf.cards[index], target), true)
    assert.equal(shelf.featured(), index)
    for (const [slot, card] of shelf.cards.entries()) {
      const distance = Math.abs(slot - index)
      assert.deepEqual({
        '--hand-side': card.hand['--hand-side'],
        '--hand-depth': card.hand['--hand-depth'],
        '--hand-layer': card.hand['--hand-layer']
      }, { '--hand-side': Math.sign(slot - index), '--hand-depth': Math.min(distance, 3), '--hand-layer': 6 - distance })
    }
    assert.equal(handClick(shelf, shelf.cards[index], '.article-title'), false)
    assert.equal(shelf.buttons[index].classList.contains('is-current'), true)
  }
  shelf.key('ArrowRight')
  assert.equal(shelf.cards[4].hand['--hand-depth'], 0)
  assert.equal(shelf.cards[0].hand['--hand-depth'], 3)
  shelf.context.toyboxCarouselCleanup()
  assert.equal(handClick(shelf, shelf.cards[0], '.article-title'), false)
  assert.equal(shelf.viewport.events.get('focusin').length, 0)
})

test('a desktop hand opens around the middle of its first five cards', () => {
  for (const [count, selected] of [[1, 0], [2, 0], [3, 1], [4, 1], [5, 2], [12, 2]]) {
    const shelf = rack({ desktopHand: true, count })
    assert.equal(shelf.featured(), selected, count)
    assert.equal(shelf.cards.filter(card => card.classList.contains('toybox-featured')).length, 1)
    assert.equal(shelf.cards.some(card => card.classList.contains('is-toybox-selected')), false)
    assert.equal(shelf.buttons[selected].classList.contains('is-current'), true)
    for (const [index, card] of shelf.cards.entries()) {
      assert.equal(card.attributes['aria-current'], index === selected ? 'true' : undefined)
      assert.deepEqual(card.hand, {
        '--hand-side': Math.sign(index - selected),
        '--hand-depth': Math.min(Math.abs(index - selected), 3),
        '--hand-layer': count - Math.abs(index - selected)
      })
    }
  }
  for (const options of [{ desktopHand: false }, { desktopHand: true, paper: true }]) {
    const shelf = rack(options)
    assert.equal(shelf.featured(), 0)
    assert.equal(shelf.cards[0].attributes['aria-current'], 'true')
    assert.equal(shelf.cards[1].attributes['aria-current'], undefined)
  }
})

test('each crossed hand edge reveals from its covered side and resets after the animation', () => {
  const shelf = rack({ desktopHand: true })
  shelf.buttons[0].emit('click')
  shelf.cards.forEach(card => { delete card.dataset.handRevealLeft; delete card.dataset.handRevealRight })
  const edges = () => shelf.cards.map(({ dataset }) => (dataset.handRevealLeft ? 'L' : '') + (dataset.handRevealRight ? 'R' : '') || '-').join(' ')
  assert.equal(edges(), '- - - - -')
  shelf.buttons[3].emit('click')
  assert.equal(edges(), '- L L L -')
  shelf.buttons[1].emit('click')
  assert.equal(edges(), '- LR R - -') // The boundary between cards 0 and 1 keeps going.
  shelf.viewport.emit('animationcancel', { type: 'animationcancel', target: shelf.cards[2], animationName: 'toybox-hand-reveal-left' })
  assert.equal(edges(), '- LR R - -')
  for (const index of [1, 2]) {
    shelf.viewport.emit('animationend', { target: shelf.cards[index], animationName: 'toybox-hand-reveal-right' })
  }
  assert.equal(edges(), '- L - - -')
  shelf.previous.emit('click')
  assert.equal(edges(), 'R - - - -')
  shelf.previous.emit('click') // Wrap back across the rack.
  assert.equal(edges(), '- L L L L')
  for (const options of [{ desktopHand: true, motionOff: true }, { desktopHand: true, systemReduced: true }, { desktopHand: true, paper: true }, {}]) {
    const other = rack(options)
    other.next.emit('click')
    assert.ok(other.cards.every(card => !card.dataset.handRevealLeft && !card.dataset.handRevealRight))
  }
})

test('a rapid reversal picks up each partially revealed edge at its painted position', () => {
  const shelf = rack({ desktopHand: true })
  shelf.buttons[0].emit('click')
  shelf.cards.forEach(card => { delete card.dataset.handRevealLeft; delete card.dataset.handRevealRight })
  shelf.buttons[2].emit('click')
  const cuts = { '--hand-cut-left': [0, 47.2, 38], '--hand-cut-right': [14.5, 0, 0] }
  shelf.window.getComputedStyle = card => ({ scale: card.index === 1 ? '.98' : '1', rotate: '0deg', getPropertyValue: key => cuts[key][card.index] + 'px' })
  shelf.buttons[0].emit('click')
  const firstReversal = [
    parseFloat(shelf.cards[0].hand['--hand-reveal-start-right']),
    parseFloat(shelf.cards[1].hand['--hand-reveal-start-right'])
  ]
  assert.ok(firstReversal.every(cut => cut > 0 && cut < shelf.cards[0].offsetWidth))
  shelf.next.emit('click')
  assert.ok(parseFloat(shelf.cards[1].hand['--hand-reveal-start-left']) > firstReversal[0])
  assert.ok(shelf.cards[1].dataset.handRevealRight && shelf.cards[1].dataset.handRevealLeft)
})

test('desktop selection reads the rack and transition before changing the hand', () => {
  for (const motionOff of [false, true]) {
    const shelf = rack({ desktopHand: true, count: 12, viewportWidth: 780, motionOff })
    const checkBeforeWrite = () => {
      assert.equal(shelf.featured(), 2)
      assert.equal(shelf.cards[3].dataset.handRevealLeft, undefined)
    }
    Object.defineProperty(shelf.viewport, 'clientWidth', { get () { checkBeforeWrite(); return 780 } })
    const style = shelf.window.getComputedStyle
    shelf.window.getComputedStyle = card => { checkBeforeWrite(); return style(card) }
    shelf.buttons[10].emit('click')
    assert.equal(shelf.featured(), 10)
    shelf.time.frame(1000)
    shelf.time.frame(1400)
    assert.equal(shelf.viewport.scrollLeft, 1326)
  }
})

test('each new rack binds card and link labels once, then updates the selected article only', () => {
  const calls = []
  const settings = { bind (element, key, params, attribute) { calls.push({ element, key, params, attribute }) } }
  for (const count of [5, 3]) {
    const shelf = rack({ desktopHand: true, count, settings })
    for (const card of shelf.cards) {
      const position = calls.filter(call => call.element === card && call.key === 'home.articlePosition')
      assert.equal(position.length, 1)
      assert.equal(position[0].params.current, card.dataset.toyboxNumber)
      assert.equal(position[0].params.total, count)
      assert.equal(position[0].attribute, 'aria-label')
      for (const link of card.readingLinks) {
        const labels = calls.filter(call => call.element === link && call.key === 'home.readTitle')
        assert.equal(labels.length, 1)
        assert.equal(labels[0].params.title, 'Post ' + card.index)
        assert.equal(labels[0].attribute, 'aria-label')
      }
    }
    calls.length = 0
    shelf.buttons[0].emit('click')
    shelf.next.emit('click')
    assert.deepEqual(calls.map(call => [call.key, call.params.title]), [['home.currentArticle', 'Post 0'], ['home.currentArticle', 'Post 1']])
    assert.ok(calls.every(call => call.element === shelf.stage && call.attribute === 'aria-label'))
    calls.length = 0
  }
})

test('the desktop hand stays put for visible cards and only reveals a clipped edge', () => {
  const shelf = rack({ desktopHand: true, viewportWidth: 780, motionOff: true })
  shelf.buttons[0].emit('click')
  shelf.scrolls.length = 0
  shelf.next.emit('click')
  shelf.key('ArrowRight')
  assert.deepEqual(shelf.scrolls, [])
  shelf.next.emit('click') // Card 3 spans 566–846.
  shelf.buttons[4].emit('click') // Card 4 spans 746–1026.
  shelf.buttons[2].emit('click')
  handClick(shelf, shelf.cards[0], '.article-title')
  shelf.time.advance(1000)
  shelf.time.frame()
  assert.equal(shelf.featured(), 0)
  assert.deepEqual(shelf.scrolls, [66, 246, 26].map(left => ({ left, behavior: 'auto' })))
})

test('returning to a visible card stops an unfinished desktop scroll', () => {
  const shelf = rack({ desktopHand: true, viewportWidth: 780, count: 12 })
  // The distant switch is still travelling when the visitor picks visible card 1.
  shelf.buttons[10].emit('click')
  shelf.time.frame(1000)
  shelf.time.frame(1005)
  const midway = shelf.viewport.scrollLeft
  assert.ok(midway > 0 && midway < shelf.cards[1].offsetLeft)
  shelf.buttons[1].emit('click')
  shelf.time.frame(1100)
  shelf.viewport.emit('scroll')
  shelf.time.advance(1000)
  assert.equal(shelf.featured(), 1)
  assert.deepEqual(shelf.scrolls, [{ left: midway, behavior: 'auto' }])
})

test('turning off motion during a desktop scroll immediately reveals the selected card', () => {
  const shelf = rack({ desktopHand: true, viewportWidth: 780, count: 12 })
  shelf.buttons[10].emit('click')
  shelf.time.frame(1000)
  shelf.time.frame(1040)
  assert.ok(shelf.viewport.scrollLeft < 1326)
  shelf.setMotion(true)
  shelf.window.emit('pixel-animation-toggle')
  assert.equal(shelf.viewport.scrollLeft, 1326)
  assert.equal(shelf.time.frames.size, 0)
})

test('a desktop resize reveals a clipped card once and a manual scroll keeps its landing position', () => {
  const shelf = rack({ desktopHand: true, viewportWidth: 780, count: 12, scrollend: true })
  shelf.buttons[2].emit('click')
  shelf.viewport.clientWidth = 720
  shelf.window.emit('resize')
  shelf.time.frame()
  assert.deepEqual(shelf.scrolls, [])
  shelf.viewport.clientWidth = 640
  shelf.window.emit('resize')
  shelf.time.frame()
  assert.deepEqual(shelf.scrolls, [{ left: 26, behavior: 'auto' }])
  shelf.viewport.emit('wheel', { deltaX: 40 })
  shelf.viewport.scrollLeft = 900
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 6)
  shelf.time.frame()
  shelf.time.advance(1000)
  assert.equal(shelf.viewport.scrollLeft, 900)
  assert.equal(shelf.scrolls.length, 1)
})

test('the desktop hand leaves alternate link actions, metadata, touch, paper and small viewports alone', () => {
  const shelf = rack({ desktopHand: true })
  for (const modifiers of [{ button: 1 }, { detail: 0 }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { pointerType: 'touch' }]) {
    assert.equal(handClick(shelf, shelf.cards[1], '.article-title', modifiers), false)
    assert.equal(shelf.featured(), 2)
  }
  for (const [selector, options] of [['.article-meta__tags', {}], ['.article-meta__categories', {}], ['.article-title', { target: '_blank' }], ['.article-title', { download: true }]]) {
    assert.equal(handClick(shelf, shelf.cards[1], selector, {}, options), false)
    assert.equal(shelf.featured(), 2)
  }
  for (const options of [{ desktopHand: false }, { desktopHand: true, paper: true }]) {
    const other = rack(options)
    assert.equal(handClick(other, other.cards[1], '.article-title'), false)
    assert.equal(other.featured(), 0)
  }
})

test('arrows on desktop card reading links select and focus the next title; Enter remains native', () => {
  const shelf = rack({ desktopHand: true })
  let focused = -1
  for (const card of shelf.cards) {
    const original = card.querySelector
    card.querySelector = selector => selector === '.article-title'
      ? { textContent: 'Post ' + card.index, focus(options) { assert.ok(options.preventScroll); focused = card.index } }
      : original(selector)
  }
  const link = { matches: selector => selector.includes('.post_cover a'), closest: selector => selector.includes('textarea') ? link : null }
  shelf.viewport.contains = element => element === link
  let handled = false
  const input = { target: link, preventDefault() { handled = true } }
  for (const options of [{ ctrlKey: true }, { shiftKey: true }, { isComposing: true }]) {
    shelf.key('ArrowRight', { ...input, ...options })
    assert.equal(handled, false)
  }
  shelf.key('ArrowRight', input)
  assert.equal(handled, true)
  assert.equal(focused, 3)
  assert.equal(shelf.featured(), 3)
  handled = false
  shelf.key('Enter', input)
  shelf.key('ArrowRight', { ...input, target: { ...link, matches: () => false } })
  assert.equal(handled, false)
  assert.equal(shelf.featured(), 3)
})

test('keyboard focus reveals an overlapped card and stays on its read control when entering backwards', () => {
  const shelf = rack({ desktopHand: true })
  const card = shelf.cards[1]
  const arrow = { closest: () => card, matches: query => query === ':focus-visible' || query === '.toybox-card-arrow' }
  shelf.document.activeElement = arrow
  shelf.viewport.contains = node => node === arrow
  let focused = false
  const get = card.querySelector
  card.querySelector = selector => selector === '.toybox-open-button' ? { focus: () => { focused = true } } : get(selector)
  shelf.viewport.emit('focusin', { target: arrow })
  assert.equal(shelf.featured(), 1)
  assert.equal(focused, true)
})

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

test('the motion preference immediately stops carousel scrolling and motion-only home styles', () => {
  const shelf = rack({ motionOff: true })
  assert.equal(shelf.stage.classList.contains('toybox-motion-off'), true)
  shelf.next.emit('click')
  assert.equal(shelf.scrolls[0].behavior, 'auto')
  shelf.setMotion(false)
  shelf.window.emit('pixel-animation-toggle')
  assert.equal(shelf.stage.classList.contains('toybox-motion-off'), false)
  shelf.next.emit('click')
  assert.equal(shelf.scrolls[1].behavior, 'smooth')
  shelf.setMotion(true)
  shelf.window.emit('storage', { key: 'pixelAnim' })
  assert.equal(shelf.stage.classList.contains('toybox-motion-off'), true)

  const home = read('source/css/home-toybox.css')
  const paper = read('source/css/paper-stage.css')
  assert.match(home, /\.toybox-stage\.toybox-motion-off \.toybox-card-track,[\s\S]*animation: none !important; transition: none !important; scroll-behavior: auto !important;/)
  assert.match(paper, /\.toybox-paper \.toybox-stage\.toybox-motion-off \.is-toybox-selected \.post_cover,[\s\S]*animation: none !important; transition: none !important;/)
  assert.doesNotMatch(paper, /paper-open 320ms|paper-scene-arrive 400ms/)

  const system = rack({ systemReduced: true })
  system.next.emit('click')
  assert.equal(system.stage.classList.contains('toybox-motion-off'), true)
  assert.equal(system.scrolls[0].behavior, 'auto', 'the system setting wins even when the stored preference says on')
})

test('the motion switch stops every selection fade and every rack transition that reduced motion stops', () => {
  const rules = cssRules(read('source/css/home-toybox.css'))
  const off = selectors(rules.find(rule => rule.selector.startsWith('.toybox-stage.toybox-motion-off ') && /animation: none !important; transition: none !important;/.test(rule.body)))
  const fades = rules.filter(rule => /animation: toybox-detail-in /.test(rule.body)).flatMap(selectors)
  const reduced = rules.filter(rule => rule.media.includes('@media (prefers-reduced-motion: reduce)')).flatMap(selectors)
  assert.equal(fades.length, 3)
  assert.equal(reduced.length, 5)
  // The stage class stands in for the page scoping, so the motion-off list names the same elements without it.
  const counterpart = selector => '.toybox-stage.toybox-motion-off ' + selector.replace(/^body\.toybox-home /, '').replace(/^#recent-posts /, '')
  for (const selector of [...fades, ...reduced]) assert.ok(off.includes(counterpart(selector)), `${selector} still moves with the motion switch off`)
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

test('a new rack width keeps the selection centred while a breakpoint resizes the cartridges', () => {
  const shelf = rack()
  shelf.buttons[4].emit('click')
  shelf.time.advance(320)
  shelf.scrolls.length = 0
  // Crossing into the tablet layout: as the resize lands, the cartridges still nearly fit (80px each), so the
  // rack cannot scroll and the first centring lands at 0.
  shelf.viewport.clientWidth = 500
  for (const index of [0, 1, 2, 3, 4]) shelf.midway.set(index, 80)
  shelf.window.emit('resize')
  shelf.time.frame()
  assert.deepEqual(shelf.scrolls, [{ left: 0, behavior: 'auto' }])
  // Their final sizes put card 4 at 884-1174px; the rack follows it to the end of its range (1186 - 500).
  shelf.midway.clear()
  shelf.time.frame()
  assert.deepEqual(shelf.scrolls[1], { left: 686, behavior: 'auto' })
  shelf.time.advance(320)
  assert.equal(shelf.scrolls.length, 2)
  assert.equal(shelf.time.frames.size, 0, 'the hold ends with the transition')
})

test('scrolling the selection out of the rack selects the middle cartridge, which stays where the visitor left it', () => {
  const shelf = rack({ scrollend: true })
  shelf.viewport.emit('pointerdown')
  // At 300px, card 0 (12-302px) shows 2px of the 600px rack, and card 2 (538-738px) is nearest its middle.
  shelf.viewport.scrollLeft = 300
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 2)
  assert.deepEqual(shelf.scrolls, [], 'no centring scroll')
  // While the sizes tween, the rack only keeps card 2's centre 338px in (638 - 300): grown to 290px behind a
  // 200px card 0, card 2 spans 448-738px, so the rack follows it to 593 - 338.
  shelf.time.frame()
  assert.deepEqual(shelf.scrolls, [{ left: 255, behavior: 'auto' }])
  shelf.time.frame()
  shelf.time.advance(320)
  assert.equal(shelf.scrolls.length, 1)
  assert.equal(shelf.time.frames.size, 0, 'the hold ends with the transition')
  // The rack's own scroll ending, and a settle that leaves the selection in view, change nothing.
  shelf.viewport.emit('scrollend')
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 2)
  assert.equal(shelf.scrolls.length, 1)
})

test('touching the rack while a hand-scrolled selection grows lets go of it', () => {
  const shelf = rack({ scrollend: true })
  shelf.viewport.emit('pointerdown')
  shelf.viewport.scrollLeft = 300
  shelf.viewport.emit('scrollend')
  shelf.viewport.emit('pointerdown')
  shelf.time.frame()
  assert.deepEqual(shelf.scrolls, [])
  assert.equal(shelf.time.timers.size, 0)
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
  // At 400px card 1 (230-520px) shows 120 of its 290px, and card 2 (centred at 638px) is nearest the middle.
  assert.equal(shelf.featured(), 2)
})

test('the selection stays while most of it is in view, so a rack that barely scrolls never jumps', () => {
  // A 1150px rack scrolls only 36px, and card 0 never leaves it.
  const shelf = rack({ viewportWidth: 1150, scrollend: true })
  shelf.viewport.emit('wheel', { deltaX: 40 })
  shelf.viewport.scrollLeft = 36
  shelf.viewport.emit('scrollend')
  assert.equal(shelf.featured(), 0)
  assert.deepEqual(shelf.scrolls, [])
  // A 1000px rack at its far end (186px) shows 116px of card 0; card 2 holds the middle, not card 4 at the end.
  const wide = rack({ viewportWidth: 1000, scrollend: true })
  wide.viewport.emit('wheel', { deltaX: 40 })
  wide.viewport.scrollLeft = 186
  wide.viewport.emit('scrollend')
  assert.equal(wide.featured(), 2)
  wide.time.advance(320)
  // Back at the start card 2 (448-738px) is still in full view, so it stays selected.
  wide.viewport.emit('wheel', { deltaX: 40 })
  wide.viewport.scrollLeft = 0
  wide.viewport.emit('scrollend')
  assert.equal(wide.featured(), 2)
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
  const paper = read('source/css/paper-stage.css')
  const short = css.slice(css.indexOf('@media (max-width: 1180px) and (max-height: 600px)'), css.indexOf('@media (max-width: 1180px) and (max-height: 440px)'))
  assert.match(short, /:not\(\.toybox-paper\) #page-header #nav \{ height: 64px; \}/)
  assert.match(short, /:not\(\.toybox-paper\) #page-header\.fixed \{ padding-top: 64px; \}/)
  assert.doesNotMatch(short, /nav-fixed/)
  assert.match(short, /--rack-height: clamp\(250px, calc\(100vh - 176px\), 520px\)/)
  assert.match(short, /@supports \(height: 1svh\) \{\s*[^}]*--rack-height: clamp\(250px, calc\(100svh - 176px\), 520px\)/)
  // The selection cursor sits 25px above a cartridge and must stay inside the scroller.
  assert.match(short, /padding-top: 26px;/)
  const landscape = css.slice(css.indexOf('@media (max-width: 1180px) and (max-height: 520px)'))
  assert.match(landscape, /\.toybox-featured \.content, [^{]*\.toybox-featured \.article-meta-wrap, [^{]*\.toybox-card-arrow \{ display: none; \}/)
  assert.match(css, /@media \(max-width: 680px\) and \(min-height: 601px\) and \(max-height: 740px\) \{[\s\S]*--rack-height: clamp\(360px, calc\(100vh - 235px\), 430px\)/)
  assert.match(paper, /#page-header\.fixed \{ padding-top: 64px; \}/)
  assert.doesNotMatch(paper.slice(paper.indexOf('@media (max-width: 1180px) and (max-height: 600px)')), /#page-header\.nav-fixed/)
  assert.match(paper, /transition: flex-grow var\(--motion-slow\) var\(--ease-out\), flex-basis var\(--motion-slow\) var\(--ease-out\), height var\(--motion-slow\) var\(--ease-out\), min-width var\(--motion-slow\) var\(--ease-out\)/)
  assert.doesNotMatch(paper, /\.toybox-featured \.article-title \{[^}]*font-size:/)
  assert.doesNotMatch(paper, /font-size var\(--motion-slow\)|line-height var\(--motion-slow\)/)
  assert.match(css, /\.toybox-card-track \{ --rack-height: clamp\(480px, calc\(100svh - 400px\), 580px\);/)
})

test('enlarged system text squeezes the featured excerpt before the open button', () => {
  const css = read('source/css/home-toybox.css')
  assert.match(css, /#recent-posts \.toybox-featured \.content \{ display: -webkit-box; flex-shrink: 1; min-height: 0;/)
  assert.match(css, /body\.toybox-home \.toybox-open-button \{ display: none; flex-shrink: 0; margin-top: auto; \}/)
  assert.doesNotMatch(css, /text-size-adjust/)
})

test('titles never shrink: the cover gives way to a sticker sized to its text, so no line is cut', () => {
  const home = cssRules(read('source/css/home-toybox.css'))
  const paper = cssRules(read('source/css/paper-stage.css'))
  // line-clamp only drops whole lines, so a title box shrunk by flex would cut through its glyphs.
  const titles = [...home, ...paper].filter(rule => selectors(rule).some(selector => selector.endsWith('.article-title')))
  const base = titles.find(rule => rule.selector === 'body.toybox-home #recent-posts .article-title')
  assert.match(base.body, /flex: 0 0 auto;/)
  assert.doesNotMatch(base.body, /min-height/)
  for (const rule of titles.filter(rule => rule !== base)) {
    assert.doesNotMatch(rule.body, /flex/, rule.selector)
    // Only a selected short-screen card reserves space for a second line.
    if (!rule.media.length || !rule.selector.endsWith('.toybox-featured .article-title')) {
      assert.doesNotMatch(rule.body, /min-height/, rule.selector)
    }
  }

  const unscoped = selector => home.find(rule => rule.selector === selector && !rule.media.length)
  assert.match(unscoped('body.toybox-home .recent-post-item .post_cover').body, /flex: 0 1000 52%;[\s\S]* min-height: 0;/)
  assert.equal(unscoped('body.toybox-home #recent-posts .recent-post-item:not(.toybox-featured) .recent-post-info').body, 'flex-basis: auto;')
  // Elsewhere the selection's sticker keeps a zero basis, so its excerpt is squeezed before the cover gives way.
  assert.match(unscoped('body.toybox-home .recent-post-item .recent-post-info').body, /flex: 1; min-height: 0;/)
  // Wherever the selection hides its excerpt, its sticker is sized to its text, so a long title never pushes Ⓐ out.
  for (const sheet of [home, paper]) {
    const hidden = sheet.filter(rule => /\.toybox-featured \.content$/.test(rule.selector) && rule.body === 'display: none;')
    assert.equal(hidden.length, 2)
    for (const rule of hidden) {
      const sized = sheet.some(other => /\.toybox-featured \.recent-post-info$/.test(other.selector) && other.body === 'flex-basis: auto;' && other.media.join() === rule.media.join())
      assert.ok(sized, rule.media.join())
    }
  }

  // Cartridge type is larger than paper's: under 440px the other cartridges keep one title line, and under 340px only that.
  const others = part => home.find(rule => rule.selector === 'body.toybox-home:not(.toybox-paper) #recent-posts .recent-post-item:not(.toybox-featured) ' + part)
  const oneLine = others('.article-title')
  assert.equal(oneLine.body, '-webkit-line-clamp: 1;')
  assert.deepEqual(oneLine.media, ['@media (max-width: 1180px) and (max-height: 440px)'])
  const noDate = others('.article-meta-wrap')
  assert.equal(noDate.body, 'display: none;')
  assert.deepEqual(noDate.media, ['@media (max-width: 1180px) and (max-height: 340px)'])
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

test('phone covers upgrade on approach or direct selection and stop observing after a page change', () => {
  let callback, root, stopped = false
  const observed = new Set()
  const viewport = {}
  const watch = evaluate(section(ANIM, '  function watchRackCovers', '  function setupToyboxCarousel'), {
    window: {
      matchMedia: () => ({ matches: true }),
      IntersectionObserver: class {
        constructor (fn, options) { callback = fn; root = options.root }
        observe (card) { observed.add(card) }
        unobserve (card) { observed.delete(card) }
        disconnect () { stopped = true }
      }
    }
  }, 'watchRackCovers')
  const removed = []
  const cards = Array.from({ length: 5 }, (_, i) => ({ querySelector: () => ({ remove: () => removed.push(i) }) }))
  const covers = watch(viewport, cards)
  assert.equal(root, viewport)
  assert.deepEqual([...observed], cards.slice(2))
  callback([{ target: cards[2], isIntersecting: true }, { target: cards[3], isIntersecting: false }])
  covers.reveal(cards[4])
  covers.reveal(cards[4])
  assert.deepEqual(removed, [2, 4])
  assert.deepEqual([...observed], [cards[3]])
  covers.disconnect()
  assert.ok(stopped)
})

test('desktop and browsers without an observer use the full rack images immediately', () => {
  for (const window of [{ matchMedia: () => ({ matches: true }) }, { matchMedia: () => ({ matches: false }), IntersectionObserver: class {} }]) {
    const watch = evaluate(section(ANIM, '  function watchRackCovers', '  function setupToyboxCarousel'), { window }, 'watchRackCovers')
    let count = 0
    const card = { querySelector: () => ({ remove: () => count++ }) }
    assert.equal(watch({}, [card, card, card]), undefined)
    assert.equal(count, 1)
  }
})
