'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const vm = require('node:vm')
const { CustomEvent, clock, eventTarget, read, storage } = require('./helpers')

const saveSource = read('source/js/toybox-save.js')
const SAVE_KEY = 'toyboxResume:v1:/blog/'

function record(overrides) {
  return JSON.stringify(Object.assign({
    version: 1,
    path: '/blog/posts/a/',
    title: 'Saved quest',
    progress: 42,
    updatedAt: 1700000000000
  }, overrides))
}

function createElement(extra) {
  const attributes = new Map()
  const listeners = new Map()
  return Object.assign({
    dataset: {},
    hidden: false,
    listeners,
    style: { properties: new Map(), setProperty(name, value) { this.properties.set(name, String(value)) } },
    textContent: '',
    addEventListener(type, listener) { listeners.set(type, listener) },
    focus() {},
    getAttribute(name) { return attributes.has(name) ? attributes.get(name) : null },
    hasAttribute(name) { return attributes.has(name) },
    removeAttribute(name) { attributes.delete(name) },
    setAttribute(name, value) { attributes.set(name, String(value)) }
  }, extra)
}

function createMount() {
  const parts = {}
  for (const name of ['link', 'cover', 'title', 'value', 'fill', 'clear']) parts[name] = createElement()
  const mount = createElement({ hidden: true, querySelector: selector => parts[selector.replace('.toybox-resume-', '')] || null })
  return { mount, parts }
}

// `local` shares one localStorage between runtimes (tabs, history entries).
function createRuntime(options = {}) {
  const local = options.local || storage(options.storage, options.failing)
  const session = options.session || storage({}, options.failing)
  const time = clock()
  const events = []
  const scrolls = []
  const replaced = []
  const bound = []
  const view = { top: 500, focused: null, home: createMount() }
  const location = { origin: 'https://example.test', pathname: options.pathname || '/blog/', search: '', hash: options.hash || '' }
  const isHome = location.pathname === '/blog/'

  const heading = createElement({ focus() { view.focused = heading } })
  const posts = { querySelector: selector => (selector === '.toybox-resume' ? view.home.mount : null) }
  const title = { textContent: '  <b>Hello</b>\n World ' }
  const cover = createElement()
  // Current pages ship the real src (native lazy loading); `cover` or `coverAttributes` can recreate old markup.
  for (const [name, value] of Object.entries(options.coverAttributes || options.cover || { src: '/blog/img/cover.webp' })) cover.setAttribute(name, value)
  // `blocks` lists the article's top-level children as [offset, height, width = 600]; tests may move them.
  const article = {
    isConnected: true,
    scrollHeight: 3000,
    children: (options.blocks || []).map(block => ({ getBoundingClientRect: () => ({ top: view.top + block[0], height: block[1], width: block.length > 2 ? block[2] : 600 }) })),
    getBoundingClientRect: () => ({ top: view.top, bottom: view.top + 3000 }),
    querySelectorAll: () => (options.headings || []).map(([id, offset]) => ({ id, getBoundingClientRect: () => ({ top: view.top + offset }) }))
  }
  const resizeObservers = []
  class ResizeObserver {
    constructor(callback) { this.callback = callback; this.targets = []; resizeObservers.push(this) }
    observe(target) { this.targets.push(target) }
    disconnect() { this.targets = [] }
  }
  const document = {
    baseURI: location.origin + location.pathname,
    body: {},
    fonts: { ready: Promise.resolve() },
    hidden: false,
    addEventListener() {},
    dispatchEvent(event) { events.push(event) },
    getElementById(id) {
      if (!isHome) return null
      return id === 'recent-posts' ? posts : id === 'toybox-recent-title' ? heading : null
    },
    querySelector(selector) {
      if (isHome) return null
      return selector === '#post-info h1' ? title : selector === '#post-info .pixel-article-sleeve-art' ? cover : null
    }
  }
  const context = eventTarget({
    CustomEvent,
    GLOBAL_CONFIG: { root: '/blog/' },
    ToyboxSettings: {
      bind(el, key, params, attribute) {
        bound.push(key + ' ' + JSON.stringify(params))
        el.setAttribute(attribute, key)
        return el
      }
    },
    URL,
    document,
    history: { state: null, replaceState(state, unused, url) { replaced.push(url); location.hash = '' } },
    innerHeight: 1000,
    localStorage: local,
    location,
    pageYOffset: 0,
    sessionStorage: session,
    scrollTo(options) { scrolls.push(options.top) },
    ...(options.resizeObserver ? { ResizeObserver } : {}),
    ...time.globals
  })
  context.window = context
  vm.runInNewContext(saveSource, context, { filename: 'toybox-save.js' })

  return {
    api: context.ToyboxSave,
    bound,
    context,
    events,
    heading,
    local,
    replaced,
    scrolls,
    timers: time.timers,
    get focused() { return view.focused },
    get mount() { return view.home.mount },
    get parts() { return view.home.parts },
    advance: time.advance,
    fire: (type, event = { type }) => context.emit(type, event),
    // Every connected ResizeObserver reports a change.
    resize() { resizeObservers.filter(observer => observer.targets.length).forEach(observer => observer.callback([])) },
    resizeObservers,
    replaceMount() { view.home = createMount() },
    save() {
      const raw = local.values.get(SAVE_KEY)
      return raw ? JSON.parse(raw) : null
    },
    setTop(top) { view.top = top },
    async settle() {
      await new Promise(resolve => setImmediate(resolve))
      while (time.frames.size) time.frame(16)
    },
    update(progress) {
      context.ToyboxSave.update({ article, path: location.pathname.replace(/\/$/, ''), progress })
    }
  }
}

test('loading the runtime twice keeps one API', () => {
  const runtime = createRuntime()
  vm.runInContext(saveSource, runtime.context)
  assert.equal(runtime.context.ToyboxSave, runtime.api)
  assert.deepEqual(Object.keys(runtime.api).sort(), ['refresh', 'update'])
})

test('an article page cached with a data-lazy-src sleeve still saves the real cover', () => {
  const runtime = createRuntime({ pathname: '/blog/posts/b/', coverAttributes: { src: 'data:image/gif;base64,placeholder', 'data-lazy-src': '/blog/img/cover.webp' } })
  runtime.update(30)
  runtime.fire('pagehide')
  assert.equal(runtime.save().cover, '/blog/img/cover.webp')
})

test('rejects unsafe or corrupt saves and renders the title as plain text', () => {
  const unsafe = [
    '{',
    record({ version: 2 }),
    record({ path: 'https://evil.test/blog/posts/a/' }),
    record({ path: '//evil.test/blog/posts/a/' }),
    record({ path: 'javascript:alert(1)' }),
    record({ path: '/blog/../admin/' }),
    record({ path: '/blog/%2f..%2fadmin/' }),
    record({ path: '/blog/%5cadmin/' }),
    record({ path: '/other/posts/a/' }),
    record({ path: '/blog/' }),
    record({ progress: '42' }),
    record({ progress: 120 }),
    record({ progress: null }),
    record({ title: 42 }),
    record({ cover: 'data:image/png;base64,AAAA' }),
    record({ cover: 'https://cdn.evil.test/a.png' }),
    record({ cover: '/private/a.png' }),
    record({ anchorId: 'part', anchorRatio: 2 }),
    record({ blockIndex: 1, blockRatio: 0.5 }),
    record({ blockIndex: 4, blockRatio: 0.5, blockCount: 4 }),
    record({ blockIndex: 1.5, blockRatio: 0.5, blockCount: 4 }),
    record({ blockIndex: 1, blockRatio: -0.1, blockCount: 4 }),
    record({ previous: 'x' }),
    record({ previous: JSON.parse(record({ path: 'javascript:alert(1)' })) }),
    record({ previous: JSON.parse(record({ path: '/blog/posts/a' })) }),
    record({ previous: JSON.parse(record({ path: '/blog/posts/b/', previous: JSON.parse(record({ path: '/blog/posts/c/' })) })) })
  ]
  for (const raw of unsafe) {
    const runtime = createRuntime({ storage: { [SAVE_KEY]: raw } })
    runtime.api.refresh()
    assert.equal(runtime.mount.hidden, true, raw)
  }

  // The save it replaced (one level) rides along; the card shows this one.
  const title = '<img src=x onerror=alert(1)>'
  const previous = JSON.parse(record({ path: '/blog/posts/b/', title: 'Older quest', progress: 60 }))
  const runtime = createRuntime({ storage: { [SAVE_KEY]: record({ title, cover: '/blog/img/a.webp', previous }) } })
  runtime.api.refresh()
  assert.equal(runtime.mount.hidden, false)
  assert.equal(runtime.parts.title.textContent, title)
  assert.equal(runtime.parts.value.textContent, '42%')
  assert.equal(runtime.parts.fill.style.width, '42%')
  assert.equal(runtime.mount.style.properties.get('--resume-progress'), '42%')
  assert.equal(runtime.parts.link.getAttribute('href'), '/blog/posts/a/#toybox-resume')
  assert.equal(runtime.parts.cover.getAttribute('src'), '/blog/img/a.webp')
  assert.equal(runtime.parts.cover.hidden, false)
  assert.equal(runtime.bound.at(-1), 'home.resumeTitle ' + JSON.stringify({ title, progress: 42 }))
})

test('storage failures leave the homepage and article usable', () => {
  const home = createRuntime({ failing: true })
  assert.doesNotThrow(() => home.api.refresh())
  assert.equal(home.mount.hidden, true)

  const article = createRuntime({ failing: true, pathname: '/blog/posts/a/' })
  assert.doesNotThrow(() => {
    article.update(40)
    article.advance(2000)
    article.update(99)
    article.fire('pagehide')
  })
})

test('throttles progress writes, flushes on pagehide and never saves 0%', () => {
  const runtime = createRuntime({
    pathname: '/blog/posts/b/',
    storage: { [SAVE_KEY]: record() },
    headings: [['part-1', 400], ['part-2', 1000]]
  })

  runtime.update(0)
  runtime.advance(5000)
  assert.equal(runtime.save().path, '/blog/posts/a/')

  runtime.update(10)
  runtime.update(20)
  runtime.setTop(-800)
  runtime.update(30)
  runtime.advance(999)
  assert.equal(runtime.save().path, '/blog/posts/a/')
  runtime.advance(1)

  const saved = runtime.save()
  assert.equal(saved.path, '/blog/posts/b/')
  assert.equal(saved.progress, 30)
  assert.equal(saved.title, '<b>Hello</b> World')
  assert.equal(saved.cover, '/blog/img/cover.webp')
  assert.equal(saved.anchorId, 'part-2')
  assert.equal(saved.anchorRatio, 0.04)

  runtime.update(45)
  runtime.fire('pagehide')
  assert.equal(runtime.save().progress, 45)
  assert.equal(runtime.timers.size, 0)
})

test('completing the saved article clears it once and greets one homepage return', () => {
  const session = storage()
  const runtime = createRuntime({
    pathname: '/blog/posts/a/',
    session,
    storage: { [SAVE_KEY]: record(), pixelAnim: 'off', 'toyboxClearedPosts:v1': '{}' }
  })
  runtime.update(60)
  runtime.update(98)
  runtime.update(100)
  runtime.advance(5000)
  assert.equal(runtime.save(), null)
  assert.equal(runtime.local.values.get('pixelAnim'), 'off')
  assert.ok(runtime.local.values.has('toyboxClearedPosts:v1'))
  assert.deepEqual(runtime.events.map(event => event.type), ['toybox:reading-complete'])

  const other = createRuntime({ pathname: '/blog/posts/b/', storage: { [SAVE_KEY]: record() } })
  other.update(99)
  assert.equal(other.save().path, '/blog/posts/a/')

  const home = createRuntime({ session })
  home.api.refresh()
  home.api.refresh()
  assert.equal(home.events.length, 1)
  assert.equal(home.events[0].type, 'toybox:reading-complete')
  assert.equal(home.events[0].detail.returned, true)
  assert.equal(home.events[0].detail.path, '/blog/posts/a/')
})

test('saves relative cover sources (relative_link) as paths inside the site', () => {
  const cases = [
    [{ src: '../../img/cover.webp' }, '/blog/img/cover.webp'],
    [{ src: 'data:image/gif;base64,placeholder', 'data-lazy-src': '../../img/lazy.png?v=2' }, '/blog/img/lazy.png?v=2'],
    [{ src: 'https://example.test/blog/img/absolute.jpg' }, '/blog/img/absolute.jpg'],
    [{ src: '../../../outside.webp' }, undefined],
    [{ src: 'https://cdn.example.test/blog/img/cover.webp' }, undefined],
    [{ src: 'data:image/png;base64,AAAA' }, undefined]
  ]
  for (const [cover, expected] of cases) {
    const runtime = createRuntime({ pathname: '/blog/posts/b/', cover })
    runtime.update(30)
    runtime.advance(1000)
    assert.equal(runtime.save().cover, expected, JSON.stringify(cover))
  }
})

test('a glance at another article keeps the save; finishing its replacement hands it back', () => {
  const earlier = record({ progress: 60, cover: '/blog/img/a.webp' })
  const glance = createRuntime({ pathname: '/blog/posts/b/', storage: { [SAVE_KEY]: earlier } })
  glance.update(4)
  glance.advance(1000)
  glance.fire('pagehide')
  assert.deepEqual(glance.save(), JSON.parse(earlier))

  const reader = createRuntime({ pathname: '/blog/posts/b/', storage: { [SAVE_KEY]: earlier } })
  reader.update(5)
  reader.advance(1000)
  assert.equal(reader.save().path, '/blog/posts/b/')
  assert.deepEqual(reader.save().previous, JSON.parse(earlier))
  // Once the slot is this article's, it follows the reader back up.
  reader.update(2)
  reader.advance(1000)
  assert.equal(reader.save().progress, 2)
  reader.update(99)
  assert.deepEqual(reader.save(), JSON.parse(earlier))
  assert.deepEqual(reader.events.map(event => event.type), ['toybox:reading-complete'])

  // An empty slot takes any progress.
  const fresh = createRuntime({ pathname: '/blog/posts/b/' })
  fresh.update(1)
  fresh.advance(1000)
  assert.equal(fresh.save().progress, 1)
})

test('the replaced save lives in the slot, so other tabs and later visits agree on it', () => {
  const slot = local => {
    const raw = local.values.get(SAVE_KEY)
    const saved = raw && JSON.parse(raw)
    return saved ? [saved.path, saved.progress, saved.previous ? saved.previous.path : null] : null
  }

  // Two tabs opened from the homepage, read in turns to the end.
  const tabs = storage()
  const tabA = createRuntime({ pathname: '/blog/posts/a/', local: tabs })
  const tabB = createRuntime({ pathname: '/blog/posts/b/', local: tabs })
  tabA.update(60)
  tabA.advance(1000)
  tabB.update(10)
  tabB.advance(1000)
  assert.deepEqual(slot(tabs), ['/blog/posts/b/', 10, '/blog/posts/a/'])
  tabA.update(80)
  tabA.advance(1000)
  assert.deepEqual(slot(tabs), ['/blog/posts/a/', 80, '/blog/posts/b/'])
  tabA.update(99)
  assert.deepEqual(slot(tabs), ['/blog/posts/b/', 10, null])
  // A is finished, so finishing B does not bring it back.
  tabB.update(50)
  tabB.advance(1000)
  tabB.update(99)
  assert.equal(slot(tabs), null)

  // Finishing the replaced article in its own tab (or cached page) drops it.
  const cached = storage({ [SAVE_KEY]: record({ progress: 60 }) })
  const pageA = createRuntime({ pathname: '/blog/posts/a/', local: cached })
  const pageB = createRuntime({ pathname: '/blog/posts/b/', local: cached })
  pageB.update(10)
  pageB.advance(1000)
  pageA.update(99)
  assert.deepEqual(slot(cached), ['/blog/posts/b/', 10, null])
  pageB.update(99)
  assert.equal(slot(cached), null)

  // The hand-back outlives the visit that replaced the save.
  const visits = storage({ [SAVE_KEY]: record({ progress: 60 }) })
  const first = createRuntime({ pathname: '/blog/posts/b/', local: visits })
  first.update(20)
  first.fire('pagehide')
  const second = createRuntime({ pathname: '/blog/posts/b/', local: visits })
  second.update(99)
  assert.deepEqual(slot(visits), ['/blog/posts/a/', 60, null])

  // Clearing the homepage card forgets the replaced save as well.
  const cleared = storage({ [SAVE_KEY]: record({ progress: 60 }) })
  const reader = createRuntime({ pathname: '/blog/posts/b/', local: cleared })
  reader.update(10)
  reader.advance(1000)
  const home = createRuntime({ local: cleared })
  home.api.refresh()
  home.parts.clear.listeners.get('click')({ preventDefault() {} })
  reader.update(30)
  reader.advance(1000)
  reader.update(99)
  assert.equal(slot(cleared), null)
})

test('restores only explicit resume links on the matching article', async () => {
  const storage = { [SAVE_KEY]: record({ anchorId: 'part-2', anchorRatio: 0.5 }) }
  const headings = [['part-1', 400], ['part-2', 1000]]

  const plain = createRuntime({ pathname: '/blog/posts/a/', storage, headings })
  plain.update(0)
  await plain.settle()
  assert.deepEqual(plain.scrolls, [])

  const other = createRuntime({ pathname: '/blog/posts/b/', hash: '#toybox-resume', storage, headings })
  other.update(0)
  await other.settle()
  assert.deepEqual(other.scrolls, [])
  assert.deepEqual(other.replaced, ['/blog/posts/b/'])

  const resumed = createRuntime({ pathname: '/blog/posts/a/', hash: '#toybox-resume', storage, headings })
  resumed.update(0)
  resumed.update(30)
  await resumed.settle()
  assert.deepEqual(resumed.scrolls, [2220])
  assert.deepEqual(resumed.replaced, ['/blog/posts/a/'])
  resumed.advance(5000)
  assert.equal(resumed.save().progress, 42)

  const fallback = createRuntime({ pathname: '/blog/posts/a', hash: '#toybox-resume', storage: { [SAVE_KEY]: record({ progress: 50 }) } })
  fallback.update(0)
  await fallback.settle()
  assert.deepEqual(fallback.scrolls, [1445])

  const interrupted = createRuntime({ pathname: '/blog/posts/a/', hash: '#toybox-resume', storage })
  interrupted.update(0)
  interrupted.fire('wheel')
  await interrupted.settle()
  assert.deepEqual(interrupted.scrolls, [])
  interrupted.update(55)
  interrupted.advance(1000)
  assert.equal(interrupted.save().progress, 55)

  const anchored = createRuntime({ pathname: '/blog/posts/a/', hash: '#toybox-resume', storage })
  anchored.update(0)
  anchored.context.location.hash = '#part-1'
  await anchored.settle()
  assert.deepEqual(anchored.scrolls, [])
  assert.deepEqual(anchored.replaced, [])
})

// Top-level blocks [offset, height, width] with the headings among them, as
// Markdown renders them: index 1 is hidden, index 3 a figure, index 4 a paragraph.
const ARTICLE = () => ({
  blocks: [[0, 300], [300, 0, 0], [320, 40], [380, 200], [600, 500], [1120, 40], [1180, 400]],
  headings: [['part-1', 320], ['part-2', 1120]]
})

// The block at `index` grows by `delta` (a late image) and pushes the rest down.
function grow(layout, index, delta) {
  const bottom = layout.blocks[index][0] + layout.blocks[index][1]
  layout.blocks[index][1] += delta
  for (const block of layout.blocks.slice(index + 1)) block[0] += delta
  for (const heading of layout.headings) if (heading[1] >= bottom) heading[1] += delta
}

test('saves the reading line as a block and the fraction above it, next to the heading anchor', () => {
  const layout = ARTICLE()
  const runtime = createRuntime({ pathname: '/blog/posts/b/', headings: layout.headings, blocks: layout.blocks })
  runtime.setTop(-400)
  runtime.update(30)
  runtime.advance(1000)
  const saved = runtime.save()
  assert.deepEqual([saved.blockIndex, saved.blockRatio, saved.blockCount], [4, 0.16, 7])
  assert.deepEqual([saved.anchorId, saved.anchorRatio], ['part-1', 0.45])
})

test('resume follows the saved block while late images resize the article, then lets go', async () => {
  const saved = { anchorId: 'part-1', anchorRatio: 0.45, blockIndex: 4, blockRatio: 0.16, blockCount: 7 }
  const layout = ARTICLE()
  const resumed = createRuntime({ pathname: '/blog/posts/a/', hash: '#toybox-resume', storage: { [SAVE_KEY]: record(saved) }, headings: layout.headings, blocks: layout.blocks, resizeObserver: true })
  resumed.update(0)
  await resumed.settle()
  // Article top 500 + block 600 + 16% of 500 - reading line 280.
  assert.deepEqual(resumed.scrolls, [900])
  // The marker leaves the address bar with the jump; a script rewriting the
  // hash afterwards (anchor.auto_update) does not end the restore.
  assert.deepEqual(resumed.replaced, ['/blog/posts/a/'])
  resumed.context.location.hash = '#part-2'

  // The figure above the saved paragraph, in the same section, loads 300px
  // taller: the jump follows the paragraph (the section alone gives 1035).
  grow(layout, 3, 300)
  resumed.resize()
  await resumed.settle()
  assert.deepEqual(resumed.scrolls, [900, 1200])
  // Progress reported meanwhile comes from the restore's own scrolling.
  resumed.update(12)
  resumed.advance(999)
  assert.equal(resumed.save().progress, 42)

  // One quiet second ends the restore; later layout changes belong to the reader.
  resumed.advance(1)
  resumed.resize()
  await resumed.settle()
  assert.deepEqual(resumed.scrolls, [900, 1200])
  resumed.update(50)
  resumed.advance(1000)
  assert.equal(resumed.save().progress, 50)

  // Another block count means the article changed: the heading anchor takes over.
  const edited = createRuntime({ pathname: '/blog/posts/a/', hash: '#toybox-resume', storage: { [SAVE_KEY]: record({ ...saved, blockCount: 8 }) }, headings: layout.headings, blocks: layout.blocks })
  edited.update(0)
  await edited.settle()
  assert.deepEqual(edited.scrolls, [1035])
})

test('a block that wraps headings yields to the finer heading anchor', async () => {
  // The whole body is one wrapper (raw HTML, a tag plugin container).
  const layout = { blocks: [[0, 3000]], headings: [['part-1', 400], ['part-2', 1000], ['part-3', 2900]] }
  const reader = createRuntime({ pathname: '/blog/posts/a/', headings: layout.headings, blocks: layout.blocks })
  // The reading line 100px into part-2.
  reader.setTop(-820)
  reader.update(30)
  reader.advance(1000)
  const saved = reader.save()
  assert.deepEqual([saved.blockIndex, saved.blockCount, saved.anchorId], [0, 1, 'part-2'])

  // An image in part-1 is 600px taller at the resume than at the save.
  layout.blocks[0][1] += 600
  for (const heading of layout.headings.slice(1)) heading[1] += 600
  const resumed = createRuntime({ pathname: '/blog/posts/a/', hash: '#toybox-resume', storage: { [SAVE_KEY]: JSON.stringify(saved) }, headings: layout.headings, blocks: layout.blocks })
  resumed.update(0)
  await resumed.settle()
  // Article top 500 + part-2 at 1600 + the same 100px - reading line 280; the
  // wrapper's fraction would land at 1540, in part-1.
  assert.deepEqual(resumed.scrolls, [1920])

  // Without a heading anchor (read before the first heading) the block is used.
  const intro = createRuntime({ pathname: '/blog/posts/a/', hash: '#toybox-resume', storage: { [SAVE_KEY]: record({ blockIndex: 0, blockRatio: 0.1, blockCount: 1 }) }, headings: layout.headings, blocks: layout.blocks })
  intro.update(0)
  await intro.settle()
  assert.deepEqual(intro.scrolls, [580])
})

test('resume stops following at the time limit or when the reader presses, taps or tabs', async () => {
  const storage = { [SAVE_KEY]: record({ progress: 50 }) }
  const busy = createRuntime({ pathname: '/blog/posts/a/', hash: '#toybox-resume', storage, resizeObserver: true })
  busy.update(0)
  await busy.settle()
  assert.equal(busy.resizeObservers[0].targets.length, 2)
  // A layout that never stays quiet for a second is followed for three seconds.
  for (let elapsed = 900; elapsed <= 3600; elapsed += 900) {
    busy.advance(900)
    busy.resize()
    await busy.settle()
  }
  assert.deepEqual(busy.scrolls, [1445, 1445, 1445, 1445])
  assert.deepEqual(busy.replaced, ['/blog/posts/a/'])
  assert.equal(busy.resizeObservers[0].targets.length, 0)

  for (const [type, key] of [['pointerdown'], ['touchstart'], ['keydown', 'Tab']]) {
    const reader = createRuntime({ pathname: '/blog/posts/a/', hash: '#toybox-resume', storage, resizeObserver: true })
    reader.update(0)
    await reader.settle()
    // Shortcut keys leave the restore running.
    reader.fire('keydown', { type: 'keydown', key: 'b' })
    reader.resize()
    await reader.settle()
    assert.deepEqual(reader.scrolls, [1445, 1445], type)
    reader.fire(type, { type, key })
    reader.resize()
    await reader.settle()
    assert.deepEqual(reader.scrolls, [1445, 1445], type)
    assert.equal(reader.timers.size, 0, type)
  }
})

test('a resume page hidden before its jump still jumps once it is shown again', async () => {
  const runtime = createRuntime({ pathname: '/blog/posts/a/', hash: '#toybox-resume', storage: { [SAVE_KEY]: record({ progress: 50 }) }, resizeObserver: true })
  runtime.update(0)
  // Fonts are ready; a hidden page keeps running timers but no frames.
  await new Promise(resolve => setImmediate(resolve))
  runtime.advance(5000)
  assert.deepEqual(runtime.scrolls, [])
  assert.deepEqual(runtime.replaced, [])

  await runtime.settle()
  assert.deepEqual(runtime.scrolls, [1445])
  assert.deepEqual(runtime.replaced, ['/blog/posts/a/'])
  // From the jump on, the restore ends as usual: here after a quiet second.
  runtime.advance(1000)
  assert.equal(runtime.timers.size, 0)
})

test('fresh homepage mounts pick up the save, clear only it and follow other tabs', () => {
  const runtime = createRuntime({ storage: { [SAVE_KEY]: record(), pixelAnim: 'on', 'toyboxClearedPosts:v1': '{"version":1,"posts":{}}' } })
  runtime.api.refresh()
  assert.equal(runtime.mount.hidden, false)

  runtime.replaceMount()
  assert.equal(runtime.mount.hidden, true)
  runtime.api.refresh()
  assert.equal(runtime.mount.hidden, false)
  assert.equal(runtime.parts.title.textContent, 'Saved quest')
  assert.equal(runtime.parts.cover.hidden, true)

  runtime.parts.clear.listeners.get('click')({ preventDefault() {} })
  assert.equal(runtime.save(), null)
  assert.equal(runtime.local.values.get('pixelAnim'), 'on')
  assert.ok(runtime.local.values.has('toyboxClearedPosts:v1'))
  assert.equal(runtime.mount.hidden, true)
  assert.equal(runtime.focused, runtime.heading)
  assert.equal(runtime.heading.getAttribute('tabindex'), '-1')

  runtime.local.setItem(SAVE_KEY, record({ title: 'From another tab' }))
  runtime.fire('storage', { key: SAVE_KEY })
  assert.equal(runtime.mount.hidden, false)
  assert.equal(runtime.parts.title.textContent, 'From another tab')
  runtime.replaceMount()
  runtime.fire('pageshow')
  assert.equal(runtime.mount.hidden, false)
  assert.equal(runtime.parts.title.textContent, 'From another tab')
})
