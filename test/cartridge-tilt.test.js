'use strict'

const assert = require('node:assert/strict')
const vm = require('node:vm')
const test = require('node:test')
const { classList, clock, eventTarget, read } = require('./helpers')
const source = read('source/js/cartridge-tilt.js')

function cartridge() {
  const styles = new Map()
  const log = []
  const card = {
    classList: classList(), styles, log, isConnected: true,
    style: {
      setProperty: (key, value) => { log.push(['set', key, value]); styles.set(key, value) },
      removeProperty: key => { log.push(['remove', key]); styles.delete(key) }
    },
    offsetParent: { getBoundingClientRect: () => ({ left: 20, top: 100 }) },
    offsetLeft: 10, offsetTop: 30, offsetWidth: 200, offsetHeight: 400, clientLeft: 1, clientTop: 1,
    controls: {}, querySelector: selector => card.controls[selector] || null,
    closest: () => card, contains: node => node === card || node === card.child
  }
  card.child = { closest: () => card }
  return card
}

// A control resting at x 53-207 and y 472-516 on screen: 14px into a sticker that sits 7px and 40px into the card,
// each inside a 1px border, on a card whose footprint starts at 30, 130.
function control(card, selector) {
  const sticker = { offsetLeft: 7, offsetTop: 40, offsetParent: card, clientLeft: 1, clientTop: 1 }
  card.controls[selector] = { offsetLeft: 14, offsetTop: 300, offsetWidth: 154, offsetHeight: 44, offsetParent: sticker }
}

function setup(options = {}) {
  const pointer = eventTarget({ matches: options.fine !== false })
  const motion = eventTarget({ matches: !!options.reduced })
  if (options.legacyMedia) {
    for (const media of [pointer, motion]) {
      const listen = media.addEventListener.bind(media)
      media.addListener = fn => listen('change', fn)
      delete media.addEventListener
    }
  }
  const document = eventTarget({ hidden: false, body: { classList: classList(['toybox-home']) } })
  const time = clock()
  const window = eventTarget({
    getComputedStyle: el => { el.log.push(['computed']); return { transform: 'none' } },
    matchMedia: query => query.includes('reduced') ? motion : pointer,
    localStorage: { getItem() { if (options.storageBlocked) throw Error('blocked'); return options.off ? 'off' : null } },
    ...time.globals
  })
  const context = vm.createContext({ window, document })
  vm.runInContext(source, context)
  return { document, window, pointer, motion, frames: time.frames, timers: time.timers, context, tick: time.frame, advance: time.advance,
    move(card, x = 130, y = 330, pointerType = 'mouse') { document.emit('pointermove', { target: card, clientX: x, clientY: y, pointerType }) }
  }
}

test('tilt is bounded and uses stable layout coordinates', () => {
  const env = setup()
  const card = cartridge()
  env.move(card, 230, 130)
  env.tick()
  assert.equal(card.styles.get('--tilt-x'), '7.00deg')
  assert.equal(card.styles.get('--tilt-y'), '9.00deg')
  assert.equal(card.styles.get('--foil-x'), '100.00%')
  env.move(card, -500, 5000)
  env.tick()
  assert.equal(card.styles.get('--tilt-x'), '-7.00deg')
  assert.equal(card.styles.get('--tilt-y'), '-9.00deg')
  env.move(card)
  env.tick()
  assert.equal(card.styles.get('--tilt-x'), '0.00deg')
  assert.equal(card.styles.get('--tilt-y'), '0.00deg')
})

test('legacy media query listeners flatten a cartridge when motion changes', () => {
  const env = setup({ legacyMedia: true })
  const card = cartridge()
  env.move(card)
  env.tick()
  assert.ok(card.classList.contains('is-tilting'))
  env.motion.matches = true
  env.motion.emit('change')
  assert.equal(card.classList.contains('is-tilting'), false)
})

test('pointer movement is batched once per frame and does not run an idle loop', () => {
  const env = setup()
  const card = cartridge()
  for (let i = 0; i < 20; i++) env.move(card, 30 + i)
  assert.equal(env.frames.size, 1)
  env.tick()
  assert.equal(env.frames.size, 0)
  assert.equal(card.styles.get('--foil-x'), '9.50%')
})

test('tilt follows the visible cartridge in an overlap even inside the old footprint', () => {
  const env = setup()
  const back = cartridge()
  const front = cartridge()
  env.move(back)
  env.tick()
  env.document.emit('pointerout', { relatedTarget: front.child, clientX: 130, clientY: 330 })
  env.move(front.child)
  env.tick()
  assert.equal(back.classList.contains('is-tilting'), false)
  assert.equal(front.classList.contains('is-tilting'), true)
})

test('moving between children keeps tilt; leaving cancels queued work and returns to rest', () => {
  const env = setup()
  const card = cartridge()
  env.move(card)
  env.document.emit('pointerout', { relatedTarget: card.child })
  assert.equal(card.classList.contains('is-tilting'), true)
  env.document.emit('pointerout', { relatedTarget: null })
  assert.equal(env.frames.size, 0)
  assert.equal(card.classList.contains('is-tilting'), false)
  assert.equal(card.styles.size, 0)
})

test('the active card keeps the pointer over its resting footprint while its tilted edge slips away', () => {
  const env = setup()
  const card = cartridge()
  const track = { closest: () => null }
  env.move(card, 225, 520)
  env.tick()
  // The tilt turned the hovered corner away, leaving the pointer over the track but inside the card's footprint.
  env.document.emit('pointerout', { relatedTarget: track, clientX: 225, clientY: 520 })
  env.document.emit('pointermove', { target: track, clientX: 226, clientY: 521, pointerType: 'mouse' })
  env.tick()
  assert.equal(card.classList.contains('is-tilting'), true)
  assert.equal(card.styles.get('--foil-x'), '98.00%')
  env.document.emit('pointermove', { target: track, clientX: 240, clientY: 521, pointerType: 'mouse' })
  assert.equal(card.classList.contains('is-tilting'), false)
  assert.match(read('source/css/cartridge-tilt.css'), /\.is-tilting \{[^}]*translateY\(-2px\);/)
})

test('a cartridge lies flat over its Ⓐ button or arrow, so their edges never slip out from under a click', () => {
  for (const [mode, selector] of [['toybox-featured', '.toybox-open-button'], ['toybox-cartridge-card', '.toybox-card-arrow']]) {
    const env = setup()
    const card = cartridge()
    card.classList.add(mode)
    control(card, selector)
    for (const [x, y, tiltX, tiltY] of [[60, 515, '0.00deg', '0.00deg'], [130, 464, '-1.17deg', '0.00deg'], [130, 440, '-3.85deg', '0.00deg'], [230, 130, '7.00deg', '9.00deg']]) {
      env.move(card, x, y)
      env.tick()
      assert.equal(card.styles.get('--tilt-x'), tiltX, `${selector} at ${x}, ${y}`)
      assert.equal(card.styles.get('--tilt-y'), tiltY, `${selector} at ${x}, ${y}`)
    }
  }
  // Flat but still lifted 2px: the controls' hit area also covers the strip of their resting place the lift uncovers.
  const css = read('source/css/cartridge-tilt.css')
  assert.match(css, /\.is-tilting \.toybox-open-button \{ position: relative; \}/)
  assert.match(css, /\.is-tilting \.toybox-open-button::after,\s*body\.toybox-home:not\(\.toybox-paper\) \.is-tilting \.toybox-card-arrow::after \{ content: ''; position: absolute; top: -1px; right: -1px; bottom: -5px; left: -1px; \}/)
})

test('leaving the footprint or the window resets the tilt', () => {
  const env = setup()
  const card = cartridge()
  env.move(card)
  env.document.emit('pointerout', { relatedTarget: { closest: () => null }, clientX: 10, clientY: 330 })
  assert.equal(card.classList.contains('is-tilting'), false)
  env.move(card)
  env.document.emit('pointerout', { relatedTarget: null, clientX: 130, clientY: 330 })
  assert.equal(card.classList.contains('is-tilting'), false)
})

test('touch, reduced motion, coarse pointers, and disabled animation remain still', () => {
  for (const option of [{ reduced: true }, { fine: false }, { off: true }, { touch: true }]) {
    const env = setup(option)
    const card = cartridge()
    env.move(card, 230, 130, option.touch ? 'touch' : 'mouse')
    env.tick()
    assert.equal(card.classList.contains('is-tilting'), false)
    assert.equal(card.styles.size, 0)
  }
})

test('clicking a card link keeps its hit target still until navigation', () => {
  const env = setup()
  const card = cartridge()
  env.move(card)
  env.tick()
  env.document.emit('pointerdown', { target: card.child, pointerType: 'mouse' })
  assert.equal(card.classList.contains('is-tilting'), true)
  env.document.emit('pointerdown', { target: {}, pointerType: 'mouse' })
  assert.equal(card.classList.contains('is-tilting'), false)
})

test('live motion preference changes and animation controls immediately clear tilt', () => {
  const env = setup()
  const card = cartridge()
  env.move(card)
  env.tick()
  env.motion.matches = true
  env.motion.emit('change')
  assert.equal(card.classList.contains('toybox-tilt-ready'), false)
  env.motion.matches = false
  env.move(card)
  env.window.emit('pixel-animation-toggle', { detail: { enabled: false } })
  env.move(card)
  assert.equal(card.classList.contains('is-tilting'), false)
  env.window.emit('pixel-animation-toggle', { detail: { enabled: true } })
  env.move(card)
  assert.equal(card.classList.contains('is-tilting'), true)
})

test('delegation supports AJAX card replacement without duplicating listeners', () => {
  const env = setup()
  const old = cartridge()
  env.move(old)
  old.isConnected = false
  env.tick()
  assert.equal(old.classList.contains('is-tilting'), false)
  env.document.emit('toybox:page-arrived')
  const next = cartridge()
  env.move(next)
  env.tick()
  assert.equal(next.classList.contains('is-tilting'), true)
  vm.runInContext(source, env.context)
  assert.equal(env.document.events.get('pointermove').length, 1)
})

test('scroll, resize, blur and keys let the tilt settle; hiding the tab or leaving the page flattens it at once', () => {
  for (const [scope, event, hard] of [['document', 'scroll'], ['window', 'resize'], ['window', 'blur'], ['document', 'keydown'], ['document', 'visibilitychange', true], ['document', 'toybox:page-arrived', true], ['document', 'pointercancel', true], ['window', 'pageswap', true]]) {
    const env = setup()
    const card = cartridge()
    env.move(card)
    env.tick()
    env[scope].emit(event)
    assert.equal(card.classList.contains('is-tilting'), false, event)
    assert.equal(card.styles.size, 0, event)
    assert.equal(card.classList.contains('toybox-tilt-ready'), !hard, event)
  }
})

test('a settled cartridge drops its 3D layer 600ms after the pointer leaves, unless it tilts again', () => {
  const env = setup()
  const card = cartridge()
  env.move(card)
  env.tick()
  env.document.emit('pointerout', { relatedTarget: null })
  assert.equal(card.classList.contains('toybox-tilt-ready'), true)
  env.advance(599)
  assert.equal(card.classList.contains('toybox-tilt-ready'), true)
  env.advance(1)
  assert.equal(card.classList.contains('toybox-tilt-ready'), false)
  env.move(card)
  env.document.emit('pointerout', { relatedTarget: null })
  env.advance(300)
  env.move(card)
  env.advance(400)
  assert.equal(card.classList.contains('toybox-tilt-ready'), true)
  assert.equal(env.timers.size, 0)
})

test('hard resets flatten every tilted or settling cartridge without a transition', () => {
  const env = setup()
  const first = cartridge()
  const second = cartridge()
  env.move(first)
  env.document.emit('pointerout', { relatedTarget: null })
  env.move(second)
  env.tick()
  first.log.length = 0
  env.window.emit('pixel-animation-toggle', { detail: { enabled: false } })
  for (const card of [first, second]) {
    assert.equal(card.classList.contains('toybox-tilt-ready'), false)
    assert.deepEqual(card.log.filter(entry => entry[1] === 'transition' || entry[0] === 'computed'), [['set', 'transition', 'none'], ['computed'], ['remove', 'transition']])
    assert.equal(card.styles.size, 0)
  }
  assert.equal(env.timers.size, 0)
})

test('the tilt follows a cartridge that a selection switch resizes under a still pointer', () => {
  const env = setup()
  const card = cartridge()
  env.move(card)
  env.tick()
  assert.equal(card.styles.get('--tilt-y'), '0.00deg')
  card.offsetWidth = 290
  env.move(card)
  env.tick()
  // The footprint is now 30px to 320px wide, so x = 130px sits at (130 - 30) / 290 of it.
  assert.equal(card.styles.get('--tilt-y'), '-2.79deg')
})

test('resting cartridges carry no transform, and foil and glare fade in from transparent', () => {
  const css = read('source/css/cartridge-tilt.css')
  const media = css.slice(css.indexOf('@media'))
  assert.match(media, /#recent-posts \.recent-post-item \{\s*transition: transform var\(--motion-slow\) var\(--ease-out\), flex-grow/)
  // Always displayed, so the first tilt fades them in rather than popping them on.
  assert.match(media, /\.toybox-card-foil \{\s*display: block;[^}]*opacity: 0;\s*\}/)
  assert.match(media, /\.toybox-card-glare \{\s*display: block;[^}]*opacity: 0;\s*\}/)
  // They fade while the card keeps its 3D layer (tilting or settling); a hard reset drops that and clears them at once.
  assert.match(media, /\.toybox-tilt-ready \.toybox-card-foil,\s*body\.toybox-home:not\(\.toybox-paper\) \.toybox-tilt-ready \.toybox-card-glare \{ transition: opacity var\(--motion-slow\) var\(--ease-out\); \}/)
  assert.doesNotMatch(media, /\.toybox-tilt-ready[^{]*\{[^}]*display/)
  assert.doesNotMatch(css, /\d+ms/)
})

test('the foil highlight paints without an extra blend layer', () => {
  const css = read('source/css/cartridge-tilt.css')
  assert.doesNotMatch(css, /mix-blend-mode/)
  assert.match(css, /\.toybox-card-foil::after \{[^}]*opacity: \.45;/)
})

test('storage failures are harmless and paper/other views do not enable the effect', () => {
  const env = setup({ storageBlocked: true })
  const card = cartridge()
  env.move(card)
  env.tick()
  assert.equal(card.classList.contains('is-tilting'), true)
  env.document.body.classList.add('toybox-paper')
  env.move(card)
  assert.equal(card.classList.contains('is-tilting'), false)
  env.document.body.classList.remove('toybox-paper', 'toybox-home')
  env.move(card)
  assert.equal(card.classList.contains('is-tilting'), false)
})
