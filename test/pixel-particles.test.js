'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const vm = require('node:vm')
const { classList, clock, eventTarget, read, storage } = require('./helpers')

const particleSource = read('source/js/pixel-particles.js')

function createRuntime(settings = {}) {
  const width = settings.width || 1440
  const height = settings.height || 900
  const time = clock()
  const appended = []
  const styleProperties = new Map()
  const elements = new Map()
  const draws = []
  let image
  let now = 0
  let allocations = 0
  let backingWidth = 300
  let backingHeight = 150

  const media = eventTarget({ matches: Boolean(settings.reducedMotion) }, true)
  const context2d = {
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    clearRect() {},
    drawImage(...args) { draws.push({ alpha: this.globalAlpha, args }) },
    setTransform() {}
  }
  const canvas = {
    // Each assignment reallocates the backing store, even with the same value.
    get width() { return backingWidth },
    set width(value) { backingWidth = value; allocations += 1 },
    get height() { return backingHeight },
    set height(value) { backingHeight = value; allocations += 1 },
    dataset: {},
    id: '',
    style: {
      cssText: '',
      setProperty(name, value, priority) { styleProperties.set(name, { value: String(value), priority: priority || '' }) },
      removeProperty(name) { styleProperties.delete(name) }
    },
    getContext(type) {
      assert.equal(type, '2d')
      return context2d
    },
    setAttribute() {}
  }
  const content = { getBoundingClientRect: () => settings.contentRect || { left: 40, right: width - 40 } }
  // layout.pug marks every is_home() page, whatever its URL; index.pug renders #recent-posts.
  const home = !settings.post && settings.home !== false
  if (home && settings.recentPosts !== false) elements.set('recent-posts', {})
  const document = eventTarget({
    body: { appendChild: element => appended.push(element), classList: classList(home && settings.homeClass !== false ? ['toybox-home'] : []) },
    documentElement: { clientHeight: height, clientWidth: width },
    hidden: false,
    readyState: 'complete',
    createElement(tag) {
      assert.equal(tag, 'canvas')
      return canvas
    },
    getElementById: id => id === 'content-inner' ? content : elements.get(id) || null,
    querySelector: selector => settings.post && selector === '#body-wrap.post #post' ? {} : null
  }, true)

  const context = eventTarget({
    Image: function Image() { image = this },
    console,
    devicePixelRatio: settings.devicePixelRatio || 1,
    document,
    innerHeight: height,
    innerWidth: width,
    localStorage: storage(settings.storage),
    location: { pathname: settings.pathname || '/' },
    GLOBAL_CONFIG: { root: settings.root || '/' },
    matchMedia: () => media,
    performance: { now: () => now },
    ...time.globals
  }, true)
  context.window = context

  vm.runInNewContext(particleSource, context, { filename: 'pixel-particles.js' })

  return {
    activeFrames: time.frames,
    // Timers and performance.now() share one clock unless a test holds time still.
    advance: (ms, elapsed = ms) => { now += elapsed; time.advance(ms) },
    timers: time.timers,
    appended,
    canvas,
    document,
    draws,
    elements,
    get allocations() { return allocations },
    get drawCount() { return draws.length },
    image,
    media,
    storage: context.localStorage,
    styleProperties,
    window: context,
    dispatch: type => document.emit(type, { type }),
    runFrame: time.frame
  }
}

function createPostRuntime(options) {
  return createRuntime(Object.assign({
    pathname: '/posts/a/',
    post: true,
    contentRect: { left: 300, right: 1140 }
  }, options))
}

test('keeps a visible but quiet homepage canvas ready for brief encounters', () => {
  const runtime = createRuntime()

  assert.equal(runtime.appended.length, 1)
  assert.equal(runtime.canvas.id, 'pixel-particles-canvas')
  assert.equal(runtime.canvas.dataset.pageKind, 'home')
  assert.equal(runtime.canvas.dataset.spriteCount, '0')
  assert.equal(runtime.canvas.dataset.encounterSlots, '3')
  assert.deepEqual(runtime.styleProperties.get('display'), {
    value: 'block',
    priority: 'important'
  })

  assert.equal(runtime.image.src, undefined)
  assert.deepEqual([runtime.canvas.width, runtime.canvas.height], [32, 42])
  assert.equal(runtime.drawCount, 0)
  assert.equal(runtime.activeFrames.size, 0)
  assert.equal(runtime.timers.size, 1)
})

test('detects the homepage from the page itself, not from its URL', () => {
  // A custom pagination_dir under a project root is still the homepage.
  assert.equal(createRuntime({ root: '/blog/', pathname: '/blog/p/2/' }).canvas.dataset.pageKind, 'home')
  assert.equal(createRuntime({ pathname: '/p/3/', recentPosts: false }).canvas.dataset.pageKind, 'home')
  assert.equal(createRuntime({ pathname: '/p/3/', homeClass: false }).canvas.dataset.pageKind, 'home')
  // Without either marker a /page/2/ URL is an ordinary page.
  assert.equal(createRuntime({ pathname: '/page/2/', home: false }).canvas.dataset.pageKind, 'page')
})

test('keeps one unobtrusive homepage encounter slot on compact viewports', () => {
  const runtime = createRuntime({
    width: 390,
    height: 844,
    contentRect: { left: 0, right: 379, top: 226 }
  })

  assert.equal(runtime.canvas.dataset.pageKind, 'home')
  assert.equal(runtime.canvas.dataset.encounterSlots, '1')
  runtime.dispatch('toybox:page-arrived')
  runtime.image.onload()
  assert.equal(runtime.canvas.dataset.spriteCount, '1')
  assert.equal(runtime.activeFrames.size, 1)
})

test('the home canvas fits one entire hop at the original viewport coordinates', () => {
  for (const dpr of [1, 1.25, 1.5, 2, 3]) {
    const ratio = Math.min(dpr, 2)
    const size = 32 * Math.round(ratio)
    const runtime = createRuntime({ width: 390, height: 844, devicePixelRatio: dpr })
    runtime.elements.set('toybox-recent-title', {
      getBoundingClientRect: () => ({ right: 140, top: 143.25, height: 36, bottom: 179.25 })
    })
    runtime.dispatch('toybox:page-arrived')
    runtime.image.onload()
    const { canvas } = runtime
    assert.equal(canvas.width, size)
    assert.equal(canvas.height, size + Math.ceil(10 * ratio))
    assert.equal(parseFloat(canvas.style.width), canvas.width / ratio)
    assert.equal(parseFloat(canvas.style.height), canvas.height / ratio)
    const x = parseFloat(canvas.style.left) * ratio
    const y = parseFloat(canvas.style.top) * ratio
    for (const [time, hop] of [[1000, 0], [1450, 10], [1900, 0]]) {
      runtime.runFrame(time)
      const { args: [, , , , , left, top, width, height] } = runtime.draws.at(-1)
      assert.equal(left + Math.round(x), Math.round(354 * ratio - size / 2))
      assert.equal(top + Math.round(y), Math.round((161.25 - hop) * ratio - size / 2))
      assert.ok(Number.isInteger(left) && Number.isInteger(top))
      assert.ok(left >= 0 && top >= 0 && left + width <= canvas.width && top + height <= canvas.height)
    }
  }
})

test('a DPI change reanchors a running encounter, then restores the viewport for ambient sprites', () => {
  const runtime = createRuntime({ contentRect: { left: 300, right: 1140 } })
  runtime.dispatch('toybox:page-arrived')
  runtime.image.onload()
  runtime.runFrame(1000)
  const { canvas } = runtime
  const x = parseFloat(canvas.style.left)
  const y = parseFloat(canvas.style.top)
  runtime.window.devicePixelRatio = 2
  runtime.window.emit('resize')
  runtime.runFrame(1200)
  runtime.runFrame(1450)
  assert.deepEqual([canvas.width, canvas.height], [64, 84])
  assert.ok(Math.abs(parseFloat(canvas.style.left) - x) <= 0.5)
  assert.ok(Math.abs(parseFloat(canvas.style.top) - y) <= 0.5)
  assert.deepEqual(runtime.draws.at(-1).args.slice(5), [0, 0, 64, 64])

  runtime.document.body.classList.remove('toybox-home')
  runtime.elements.delete('recent-posts')
  runtime.window.emit('resize')
  runtime.runFrame(1500)
  assert.deepEqual([canvas.style.left, canvas.style.top], ['0px', '0px'])
  assert.deepEqual([canvas.width, canvas.height], [2880, 1800])
  assert.equal(canvas.dataset.encounter, '')
  assert.equal(canvas.dataset.spriteCount, '3')
})

test('renders a static scene for reduced motion and honors an explicit animation toggle', () => {
  const runtime = createPostRuntime({ reducedMotion: true })

  runtime.image.onload()
  assert.ok(runtime.drawCount >= 2)
  assert.equal(runtime.activeFrames.size, 0)
  assert.equal(runtime.timers.size, 0)

  runtime.storage.setItem('pixelAnim', 'on')
  runtime.window.emit('pixel-animation-toggle')
  assert.equal(runtime.timers.size, 1)

  runtime.storage.setItem('pixelAnim', 'off')
  runtime.window.emit('pixel-animation-toggle')
  assert.equal(runtime.timers.size, 0)
  assert.equal(runtime.activeFrames.size, 0)
})

test('keeps one canvas alive across color-mode changes', () => {
  const runtime = createRuntime()
  const canvas = runtime.canvas

  runtime.dispatch('toybox:page-arrived')
  runtime.image.onload()
  runtime.dispatch('toybox:color-mode-change')

  assert.equal(runtime.appended.length, 1)
  assert.equal(runtime.canvas, canvas)
  assert.equal(runtime.canvas.dataset.encounter, 'page')
  assert.equal(runtime.canvas.dataset.spriteCount, '1')
  assert.equal(runtime.activeFrames.size, 1)
})

test('reacts when the system reduced-motion preference changes', () => {
  const runtime = createPostRuntime()
  runtime.image.onload()
  assert.equal(runtime.timers.size, 1)

  runtime.media.emit('change', { matches: true })
  assert.equal(runtime.timers.size, 0)

  runtime.media.emit('change', { matches: false })
  assert.equal(runtime.timers.size, 1)
})

test('pagination arrival shows one brief sprite and then stops animating', () => {
  const runtime = createRuntime()
  runtime.dispatch('toybox:page-arrived')
  runtime.image.onload()

  assert.equal(runtime.canvas.dataset.encounter, 'page')
  assert.equal(runtime.canvas.dataset.spriteCount, '1')
  assert.equal(runtime.activeFrames.size, 1)

  const draws = runtime.drawCount
  runtime.runFrame(1000)
  assert.equal(runtime.drawCount, draws + 1)
  runtime.runFrame(2000)
  assert.equal(runtime.canvas.dataset.encounter, 'page')
  runtime.runFrame(2900)
  assert.equal(runtime.canvas.dataset.encounter, '')
  assert.equal(runtime.canvas.dataset.spriteCount, '0')
  assert.equal(runtime.activeFrames.size, 0)
})

test('repeated arrivals replace the encounter without stacking frames, timers or canvases', () => {
  const runtime = createRuntime()
  const allocations = runtime.allocations
  runtime.dispatch('toybox:page-arrived')
  runtime.image.onload()
  for (let index = 1; index < 6; index++) runtime.dispatch('toybox:page-arrived')
  assert.equal(runtime.allocations, allocations)

  assert.equal(runtime.appended.length, 1)
  assert.equal(runtime.canvas.dataset.spriteCount, '1')
  assert.equal(runtime.canvas.dataset.encounterCount, '6')
  assert.equal(runtime.activeFrames.size, 1)
  assert.equal(runtime.timers.size, 1)
})

test('idle encounters wait fifteen to twenty-five seconds on the homepage', () => {
  const runtime = createRuntime()
  const [idle] = runtime.timers.values()

  assert.ok(idle.delay >= 15000 && idle.delay < 25000)
  runtime.advance(idle.delay - 1)
  assert.equal(runtime.image.src, undefined)
  assert.equal(runtime.canvas.dataset.encounter, '')
  runtime.advance(1)
  assert.ok(runtime.image.src.endsWith('img/toybox-sprites/atlas.png?v=platform-1'))
  assert.equal(runtime.activeFrames.size, 0)
  runtime.image.onload()
  assert.equal(runtime.canvas.dataset.encounter, 'idle')
  assert.equal(runtime.timers.size, 1)
  assert.equal(runtime.activeFrames.size, 1)
})

test('a returning completion waits for the atlas and greets with a featured sprite', () => {
  const runtime = createRuntime()
  runtime.dispatch('toybox:reading-complete')
  assert.ok(runtime.image.src.endsWith('img/toybox-sprites/atlas.png?v=platform-1'))
  assert.equal(runtime.canvas.dataset.encounter, '')

  runtime.image.onload()
  const sprite = Number(runtime.canvas.dataset.encounterSprite)
  assert.equal(runtime.canvas.dataset.encounter, 'complete')
  assert.ok(sprite >= 80 && sprite <= 95)
})

test('a slow atlas load retains only the latest request and respects subsequent cancellation', () => {
  const runtime = createRuntime()
  runtime.dispatch('toybox:page-arrived')
  runtime.dispatch('toybox:reading-complete')
  runtime.dispatch('toybox:color-mode-change')
  runtime.advance(30000)
  assert.equal(runtime.timers.size, 0)
  runtime.image.onload()
  assert.equal(runtime.canvas.dataset.encounter, 'complete')
  assert.equal(runtime.canvas.dataset.encounterCount, '1')

  const cancelled = createRuntime()
  cancelled.dispatch('toybox:page-arrived')
  cancelled.window.emit('pixel-animation-toggle', { detail: { enabled: false } })
  cancelled.image.onload()
  assert.equal(cancelled.canvas.dataset.encounter, '')
  assert.equal(cancelled.timers.size, 0)
  assert.equal(cancelled.activeFrames.size, 0)
})

test('encounters pause when motion is off, reduced or the tab is hidden', () => {
  const off = createRuntime({ storage: { pixelAnim: 'off' } })
  off.dispatch('toybox:page-arrived')
  assert.equal(off.image.src, undefined)
  assert.equal(off.canvas.dataset.encounter, '')
  assert.equal(off.timers.size, 0)

  const reduced = createRuntime({ reducedMotion: true })
  reduced.dispatch('toybox:reading-complete')
  assert.equal(reduced.image.src, undefined)
  assert.equal(reduced.canvas.dataset.encounter, '')
  assert.equal(reduced.timers.size, 0)

  reduced.storage.setItem('pixelAnim', 'on')
  reduced.window.emit('pixel-animation-toggle')
  reduced.dispatch('toybox:page-arrived')
  assert.ok(reduced.image.src.endsWith('img/toybox-sprites/atlas.png?v=platform-1'))
  reduced.image.onload()
  assert.equal(reduced.canvas.dataset.encounter, 'page')

  reduced.document.hidden = true
  reduced.dispatch('visibilitychange')
  assert.equal(reduced.canvas.dataset.encounter, '')
  assert.equal(reduced.activeFrames.size, 0)
  assert.equal(reduced.timers.size, 0)
  reduced.dispatch('toybox:page-arrived')
  assert.equal(reduced.canvas.dataset.encounter, '')
})

test('article pages keep their ambient sprites and ignore homepage encounters', () => {
  const runtime = createPostRuntime()
  runtime.image.onload()

  assert.equal(runtime.canvas.dataset.pageKind, 'post')
  assert.equal(runtime.canvas.dataset.spriteCount, '2')
  const [ambient] = runtime.timers.values()
  assert.equal(ambient.delay, 100)
  runtime.dispatch('toybox:page-arrived')
  runtime.dispatch('toybox:reading-complete')
  assert.equal(runtime.canvas.dataset.encounter, '')
  assert.equal(runtime.canvas.dataset.spriteCount, '2')
  // Only the ambient drift timer: no animation frames, no idle encounter.
  assert.equal(runtime.timers.size, 1)
  assert.equal(runtime.activeFrames.size, 0)
})

test('article pages repaint only when a sprite lands on a new pixel', () => {
  const runtime = createPostRuntime()
  runtime.image.onload()
  const settled = runtime.drawCount

  // The timer keeps firing, but sprites still on the same pixels are not repainted.
  for (let tick = 0; tick < 5; tick++) runtime.advance(100, 0)
  assert.equal(runtime.drawCount, settled)
  assert.equal(runtime.timers.size, 1)

  // Over four seconds the drift reaches new whole pixels on only some ticks.
  for (let tick = 0; tick < 40; tick++) runtime.advance(100)
  const repaints = (runtime.drawCount - settled) / 2
  assert.ok(repaints > 0)
  assert.ok(repaints < 30, `${repaints} repaints in 40 ticks`)
})

test('a theme switch or a returning tab repaints the unchanged scene once', () => {
  const runtime = createPostRuntime({ reducedMotion: true })
  runtime.image.onload()
  const settled = runtime.drawCount

  runtime.dispatch('toybox:color-mode-change')
  assert.equal(runtime.drawCount, settled + 2)
  runtime.dispatch('visibilitychange')
  assert.equal(runtime.drawCount, settled + 4)
})

test('resizing reallocates the canvas only when its pixel size changes', () => {
  const runtime = createPostRuntime()
  runtime.image.onload()
  const allocations = runtime.allocations

  runtime.window.emit('resize')
  runtime.runFrame(16)
  assert.equal(runtime.allocations, allocations)

  runtime.window.innerHeight = 700
  runtime.document.documentElement.clientHeight = 700
  runtime.window.emit('resize')
  runtime.runFrame(32)
  assert.equal(runtime.allocations, allocations + 2)
  assert.equal(runtime.canvas.height, 700)
})

test('ambient sprites keep 32 px art on whole device pixels at every pixel ratio', () => {
  for (const [ratio, size] of [[1, 32], [1.25, 32], [1.5, 64], [2, 64], [3, 64]]) {
    const runtime = createPostRuntime({ devicePixelRatio: ratio })
    runtime.image.onload()
    for (let tick = 0; tick < 12; tick++) runtime.advance(100)

    assert.equal(runtime.canvas.width, Math.round(1440 * Math.min(ratio, 2)))
    assert.ok(runtime.draws.length >= 2)
    runtime.draws.forEach(({ alpha, args: [, , , width, height, left, top, drawnWidth, drawnHeight] }) => {
      assert.deepEqual([width, height, drawnWidth, drawnHeight], [32, 32, size, size], `ratio ${ratio}`)
      assert.ok(Number.isInteger(left) && Number.isInteger(top), `ratio ${ratio}: ${left}, ${top}`)
      assert.ok(alpha >= 0.6 && alpha <= 0.84)
    })
  }
})

test('homepage encounters keep a steady 30 fps on a 60 Hz display', () => {
  const runtime = createRuntime()
  runtime.dispatch('toybox:page-arrived')
  runtime.image.onload()
  const before = runtime.drawCount

  // The fade-in changes alpha on every accepted frame, so each one paints.
  for (let frame = 0; frame <= 16; frame++) runtime.runFrame(1000 + frame * 1000 / 60)
  assert.equal(runtime.drawCount - before, 9)
})

test('sprite preview uses the same single-encounter lifecycle and honors motion controls', () => {
  const runtime = createRuntime()
  const preview = index => {
    const detail = { index }
    runtime.window.emit('pixel-sprite-preview', { detail })
    return detail.shown
  }
  // Queued until the atlas arrives, then played.
  assert.equal(preview(88), true)
  assert.ok(runtime.image.src.endsWith('img/toybox-sprites/atlas.png?v=platform-1'))
  runtime.image.onload()
  assert.equal(runtime.canvas.dataset.encounter, 'preview')
  assert.equal(runtime.canvas.dataset.encounterSprite, '88')
  assert.equal(runtime.activeFrames.size, 1)
  assert.equal(runtime.appended.length, 1)
  assert.equal(preview(123), false)
  assert.equal(runtime.canvas.dataset.encounterSprite, '88')
  runtime.storage.setItem('pixelAnim', 'off')
  runtime.window.emit('pixel-animation-toggle')
  assert.equal(preview(89), false)
  assert.equal(runtime.canvas.dataset.encounter, '')
  assert.equal(runtime.activeFrames.size, 0)
})

test('sprite previews land on a rail slot the open lab leaves visible', () => {
  const runtime = createRuntime()
  const preview = index => {
    const detail = { index }
    runtime.window.emit('pixel-sprite-preview', { detail })
    return detail.shown
  }
  const lab = { hidden: false, rect: { left: 900, right: 1440, top: 0, bottom: 900 } }
  lab.getBoundingClientRect = () => lab.rect
  runtime.elements.set('pixel-sprite-test-panel', lab)

  // The lab covers the right rail: every preview picks the left one.
  for (let index = 80; index < 90; index++) {
    assert.equal(preview(index), true)
    if (index === 80) runtime.image.onload()
    runtime.draws.length = 0
    runtime.runFrame(5000 + index * 1000)
    runtime.runFrame(5300 + index * 1000)
    const [{ args }] = runtime.draws
    const left = parseFloat(runtime.canvas.style.left) + args[5]
    assert.ok(left + args[7] < lab.rect.left, `sprite ${index} drawn at ${left}`)
  }

  // A full-screen lab (phones) hides every slot, so nothing plays.
  lab.rect = { left: 0, right: 1440, top: 0, bottom: 900 }
  assert.equal(preview(91), false)
  assert.equal(runtime.canvas.dataset.encounterSprite, '89')

  // A closed lab hides nothing.
  lab.hidden = true
  assert.equal(preview(92), true)
  assert.equal(runtime.canvas.dataset.encounterSprite, '92')
})

test('phone-width article pages leave the canvas idle and skip the sprite atlas', () => {
  const runtime = createPostRuntime({ width: 375, height: 812, contentRect: { left: 0, right: 375 } })

  assert.equal(runtime.canvas.dataset.pageKind, 'post')
  assert.deepEqual([runtime.canvas.width, runtime.canvas.height], [1, 1])
  assert.equal(runtime.canvas.dataset.spriteCount, '0')
  assert.equal(runtime.activeFrames.size, 0)
  assert.equal(runtime.timers.size, 0)
  assert.equal(runtime.image.src, undefined)

  runtime.storage.setItem('pixelAnim', 'on')
  runtime.window.emit('pixel-animation-toggle', { detail: { enabled: true } })
  runtime.dispatch('visibilitychange')
  assert.equal(runtime.activeFrames.size, 0)
  assert.equal(runtime.timers.size, 0)
})

test('reads the motion preference once instead of on every frame', () => {
  const runtime = createPostRuntime()
  let reads = 0
  const getItem = runtime.storage.getItem
  runtime.storage.getItem = key => { reads += 1; return getItem(key) }
  assert.ok(runtime.image.src.endsWith('img/toybox-sprites/atlas.png?v=platform-1'))
  runtime.image.onload()

  for (let tick = 1; tick <= 30; tick++) runtime.advance(100)
  assert.equal(reads, 0)
  assert.equal(runtime.timers.size, 1)

  runtime.storage.setItem('pixelAnim', 'off')
  runtime.window.emit('storage', { key: 'pixelAnim', newValue: 'off' })
  assert.equal(runtime.timers.size, 0)

  runtime.window.emit('pixel-animation-toggle', { detail: { enabled: true } })
  assert.equal(runtime.timers.size, 1)
})
