'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const vm = require('node:vm')
const { clock, eventTarget, read, storage } = require('./helpers')

const dinoSource = read('source/js/pixel-dino.js')
const DOT = '#f4d76b'
const GROUND = '#b98b5f'
const PAC_EYE = '#ca8a04'

// pixel-dino.js in a footer whose content box is `width` CSS px wide, inside a
// wider viewport. `rects` holds the fills since the last clear.
function createDino(settings = {}) {
  const time = clock()
  const media = eventTarget({ matches: Boolean(settings.reducedMotion) })
  let cssWidth = settings.width || 1152
  let hidden = false
  let attached = false
  let allocations = 0
  let paints = 0
  let backingWidth = 300
  let backingHeight = 150
  let rects = []
  let arcs = []
  let intersect
  let resizeObserved

  const context2d = {
    fillStyle: '',
    imageSmoothingEnabled: true,
    clearRect() { rects = []; arcs = [] },
    fillRect(x, y, w, h) {
      if (this.fillStyle === GROUND) paints += 1
      rects.push({ color: this.fillStyle, x, y, w, h })
    },
    save() {},
    restore() {},
    beginPath() {},
    moveTo() {},
    arc(x, y, radius, start, end, anticlockwise) { arcs.push({ x, y, radius, start, end, anticlockwise: Boolean(anticlockwise) }) },
    closePath() {},
    fill() {}
  }
  const canvas = {
    get width() { return backingWidth },
    set width(value) { backingWidth = value; allocations += 1 },
    get height() { return backingHeight },
    set height(value) { backingHeight = value; allocations += 1 },
    get clientWidth() { return attached && !hidden ? cssWidth : 0 },
    parentNode: null,
    style: { cssText: '' },
    setAttribute() {},
    getContext: () => context2d
  }
  const footer = {
    get clientWidth() { return cssWidth + 48 },
    appendChild(element) { attached = true; element.parentNode = footer }
  }
  const document = eventTarget({
    hidden: false,
    readyState: 'complete',
    body: footer,
    documentElement: { clientWidth: 1920 },
    createElement: () => canvas,
    getElementById: id => id === 'footer' ? footer : null,
    querySelector: () => null
  })
  const context = eventTarget({
    devicePixelRatio: settings.devicePixelRatio || 1,
    document,
    innerWidth: 1920,
    localStorage: storage(settings.storage),
    matchMedia: () => media,
    IntersectionObserver: function IntersectionObserver(callback) { intersect = callback; this.observe = () => {} },
    ResizeObserver: function ResizeObserver(callback) { resizeObserved = callback; this.observe = () => {} },
    ...time.globals
  })
  context.window = context
  vm.runInNewContext(dinoSource, context, { filename: 'pixel-dino.js' })

  let now = 0
  return {
    canvas,
    media,
    time,
    window: context,
    get allocations() { return allocations },
    get paints() { return paints },
    get rects() { return rects },
    get arcs() { return arcs },
    show: (visible = true) => intersect([{ isIntersecting: visible }]),
    // A layout change: the observer reports the canvas box, then a frame runs the fit.
    resize(width, { ratio, display = true } = {}) {
      if (width) cssWidth = width
      hidden = !display
      if (ratio) context.devicePixelRatio = ratio
      resizeObserved([{ contentRect: { width: hidden ? 0 : cssWidth } }])
    },
    // Run animation frames for `ms` at `hz`; returns the time reached.
    play(ms, hz = 60) {
      const end = now + ms
      while (now < end) {
        now += 1000 / hz
        time.frame(now)
      }
      return now
    }
  }
}

// Left edges of the 1 px dots (big dots blink, so they are left out).
const smallDots = runtime => runtime.rects.filter(rect => rect.color === DOT && rect.w === 3 * runtime.canvas.height / 64).map(rect => rect.x)
const pacEye = runtime => runtime.rects.find(rect => rect.color === PAC_EYE)

test('the footer canvas measures its own box, not the viewport, at the screen density', () => {
  const plain = createDino({ width: 1152 })
  assert.equal(plain.canvas.width, 1152)
  assert.equal(plain.canvas.height, 64)

  const dense = createDino({ width: 1152, devicePixelRatio: 1.5 })
  assert.equal(dense.canvas.width, 1728)
  assert.equal(dense.canvas.height, 96)

  // Very dense screens cap at 2x; the browser scales the last step.
  const phone = createDino({ width: 327, devicePixelRatio: 3 })
  assert.equal(phone.canvas.width, 654)
  assert.equal(phone.canvas.height, 128)
})

test('every block lands on whole device pixels, even at fractional densities', () => {
  for (const devicePixelRatio of [1, 1.25, 1.5, 2]) {
    const runtime = createDino({ devicePixelRatio })
    runtime.show()
    runtime.play(1200)
    assert.ok(runtime.rects.length > 50)
    for (const rect of runtime.rects) {
      assert.ok([rect.x, rect.y, rect.w, rect.h].every(Number.isInteger), `${devicePixelRatio}x: ${JSON.stringify(rect)}`)
    }
    // The ground spans the whole canvas, so nothing is stretched or cut off.
    const ground = runtime.rects.find(rect => rect.color === GROUND)
    assert.equal(ground.x, 0)
    assert.equal(ground.w, runtime.canvas.width)
  }
})

test('a phone address bar leaves the scene alone and a new width keeps eaten dots', () => {
  const runtime = createDino({ width: 1152 })
  runtime.show()
  runtime.play(2600)
  const before = smallDots(runtime)
  // Pac-Man has eaten the first few dots by now (one art pixel is 3 px here).
  assert.ok(before[0] > 3 * 28)
  const allocations = runtime.allocations

  // Same width: the observer may fire, but nothing reallocates or resets.
  runtime.resize(1152)
  runtime.window.emit('resize')
  runtime.play(20)
  assert.equal(runtime.allocations, allocations)

  // Hidden in a collection view: a zero-width box is ignored.
  runtime.resize(1152, { display: false })
  runtime.play(20)
  assert.equal(runtime.allocations, allocations)

  // Narrower: the row is trimmed at the far end and no eaten dot comes back.
  runtime.resize(600)
  runtime.play(20)
  assert.equal(runtime.canvas.width, 600)
  assert.deepEqual(smallDots(runtime), before.filter(x => x < 600))
})

test('a density change from zoom or another screen resizes without a new width', () => {
  const runtime = createDino({ width: 1152 })
  runtime.show()
  runtime.play(100)
  runtime.window.devicePixelRatio = 2
  runtime.window.emit('resize')
  runtime.play(20)
  assert.equal(runtime.canvas.width, 2304)
  assert.equal(runtime.canvas.height, 128)
})

test('another tab and the system setting both reach the footer scene', () => {
  const runtime = createDino()
  runtime.show()
  runtime.play(100)
  assert.equal(runtime.time.frames.size, 1)

  // Motion turned off in another tab: the loop stops and the footer clears.
  runtime.window.localStorage.setItem('pixelAnim', 'off')
  runtime.window.emit('storage', { key: 'pixelAnim' })
  assert.equal(runtime.time.frames.size, 0)
  assert.deepEqual(runtime.rects, [])

  // Cleared storage plus reduced motion: one still frame, no loop.
  runtime.window.localStorage.removeItem('pixelAnim')
  runtime.media.matches = true
  const paints = runtime.paints
  runtime.media.emit('change')
  assert.equal(runtime.time.frames.size, 0)
  assert.equal(runtime.paints, paints + 1)

  // The system setting relaxes: the loop resumes.
  runtime.media.matches = false
  runtime.media.emit('change')
  assert.equal(runtime.time.frames.size, 1)

  // An unrelated key changes nothing.
  runtime.window.emit('storage', { key: 'toybox-locale' })
  assert.equal(runtime.time.frames.size, 1)
})

test('the footer scene steps thirty times a second at the same speed on any display', () => {
  const sixty = createDino()
  sixty.show()
  sixty.play(1000, 60)
  assert.ok(sixty.paints >= 29 && sixty.paints <= 31, `${sixty.paints} paints at 60 Hz`)

  const fast = createDino()
  fast.show()
  fast.play(1000, 144)
  assert.ok(fast.paints >= 27 && fast.paints <= 31, `${fast.paints} paints at 144 Hz`)

  // Pac-Man covers the same ground either way.
  assert.ok(Math.abs(pacEye(sixty).x - pacEye(fast).x) <= 3)
  assert.ok(pacEye(sixty).x > 3 * 20)
})

test('Pac-Man keeps his whole body facing either way', () => {
  // A narrow footer turns him round within two seconds.
  const runtime = createDino({ width: 120 })
  runtime.show()
  const facings = new Set()
  for (let step = 0; step < 90; step++) {
    runtime.play(1000 / 30)
    const body = runtime.arcs[0]
    const eye = pacEye(runtime)
    if (!body) continue
    facings.add(eye.x < body.x ? 'right' : 'left')
    // The fill sweeps the long way round, so at most the mouth is missing.
    const sweep = body.anticlockwise ? body.start - body.end : body.end - body.start
    assert.ok(sweep >= Math.PI * 2 - 1.5 && sweep <= Math.PI * 2, `sweep ${sweep} facing ${eye.x < body.x ? 'right' : 'left'}`)
  }
  assert.deepEqual([...facings].sort(), ['left', 'right'])
})
