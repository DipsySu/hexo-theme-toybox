'use strict'

const assert = require('node:assert/strict')
const vm = require('node:vm')
const test = require('node:test')
const { classList, clock, eventTarget, read } = require('./helpers')
const source = read('source/js/search/local-search.js').split(';(() => {')[0]

function searchFixture(fetch) {
  const events = []
  const context = { fetch, Event, AbortController, setTimeout, clearTimeout, URL, location: { origin: 'https://example.test' }, window: { dispatchEvent: event => events.push(event.type) } }
  vm.runInNewContext(source + '\nthis.Search = LocalSearch', context)
  const search = new context.Search({ path: '/search.json' })
  // Runs a query inside the vm with a watchdog, so a hang fails the test instead of freezing it.
  const query = keywords => {
    context.keywords = keywords
    context.search = search
    return vm.runInContext('search.getResultItems(keywords)', context, { timeout: 1000 })
  }
  return { search, events, query }
}

test('search retries after a network failure without getting stuck loading', async () => {
  let attempts = 0
  const { search, events } = searchFixture(async () => {
    if (++attempts === 1) throw new Error('offline')
    return { ok: true, text: async () => JSON.stringify([{ title: 'Hello', content: 'Search works', url: '/hello/' }]) }
  })
  assert.equal(await search.fetchData(), false)
  assert.equal(search.state, 'error')
  assert.equal(search.isfetched, false)
  assert.equal(await search.fetchData(), true)
  assert.equal(attempts, 2)
  assert.equal(search.getResultItems(['hello']).length, 1)
  assert.deepEqual(events, ['search:loading', 'search:error', 'search:loading', 'search:loaded'])
})

test('search rejects HTTP and parsing failures before marking the index loaded', async () => {
  for (const response of [{ ok: false }, { ok: true, text: async () => '{invalid' }, { ok: true, text: async () => '{}' }]) {
    const { search } = searchFixture(async () => response)
    assert.equal(await search.fetchData(), false)
    assert.equal(search.isfetched, false)
    assert.equal(search.request, null)
  }
})

test('search shares in-flight requests and reuses a successfully parsed index', async () => {
  let finish
  let requests = 0
  const { search } = searchFixture(() => { requests++; return new Promise(resolve => { finish = resolve }) })
  const first = search.fetchData()
  assert.equal(search.fetchData(), first)
  finish({ ok: true, text: async () => '[]' })
  assert.equal(await first, true)
  assert.equal(await search.fetchData(), true)
  assert.equal(requests, 1)
})

test('search revalidates the unversioned index instead of trusting a cached copy', async () => {
  const calls = []
  const { search } = searchFixture(async (url, options) => {
    calls.push({ url, options })
    return { ok: true, text: async () => '[]' }
  })
  assert.equal(await search.fetchData(), true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/search.json')
  assert.equal(calls[0].options.cache, 'no-cache')
  assert.ok(calls[0].options.signal)
})

test('a versioned CDN index uses the format in its pathname', async () => {
  const { search } = searchFixture(async () => ({ ok: true, text: async () => '[]' }))
  search.path = 'https://cdn.example.test/index/search.JSON?v=3#cache'
  assert.equal(await search.fetchData(), true)
})

test('search escapes index content and rejects script URLs', async () => {
  const { search } = searchFixture(async () => ({ ok: true, text: async () => JSON.stringify([
    { title: '<img src=x>', content: 'An &lt;img onerror&gt; probe', url: '/post/' },
    { title: 'Bad', url: 'javascript:alert(1)' }
  ]) }))
  await search.fetchData()
  assert.equal(search.datas.length, 1)
  assert.equal(search.datas[0].title, '<img src=x>')
  const [hit] = search.getResultItems(['img'])
  assert.match(hit.item, /&lt;<mark class="search-keyword">img<\/mark> src=x&gt;/)
  assert.match(hit.item, /An &lt;<mark class="search-keyword">img<\/mark> onerror&gt; probe/)
  assert.doesNotMatch(hit.item, /<img/)
  const [plain] = search.getResultItems(['probe'])
  assert.match(plain.item, /<span class="search-result-title">&lt;img src=x&gt;<\/span>/)
})

test('search decodes the HTML index once so code symbols match and entity names do not', async () => {
  const { search } = searchFixture(async () => ({ ok: true, text: async () => JSON.stringify([
    { title: 'Shifts & arrows', content: '<p>a &lt;&lt; 2 &amp;&amp; b =&gt; c</p>\n<pre>if (x) &#123; y &#125; &#x2F;&#x2F; done</pre>', url: '/code/' },
    { title: 'Speech', content: 'He said &quot;hi&quot; &amp;lt;b&amp;gt; &#39;ok&#39;', url: '/speech/' }
  ]) }))
  await search.fetchData()
  assert.equal(search.datas[0].title, 'Shifts & arrows')
  assert.equal(search.datas[0].content, 'a << 2 && b => c\nif (x) { y } // done')
  // One decoding pass only: an escaped entity in the article stays visible as written.
  assert.equal(search.datas[1].content, `He said "hi" &lt;b&gt; 'ok'`)
  for (const symbol of ['<<', '&&', '=>', '{', '//']) assert.equal(search.getResultItems([symbol]).length, 1, symbol)
  for (const name of ['quot', '125', '#x2f', 'amp']) assert.equal(search.getResultItems([name]).length, 0, name)
  assert.match(search.getResultItems(['=>'])[0].item, /b <mark class="search-keyword">=&gt;<\/mark> c/)
  assert.match(search.getResultItems(['said'])[0].item, /He <mark class="search-keyword">said<\/mark> &quot;hi&quot; &amp;lt;b&amp;gt; &#39;ok&#39;/)
})

test('search shows titles as written: the index holds them as plain text, not HTML', async () => {
  const { search } = searchFixture(async () => ({ ok: true, text: async () => JSON.stringify([
    { title: 'HTML 里的 &lt; 和 &amp;copy;', content: 'Entities', url: '/entities/' },
    { title: 'iOS 扩展&代理&通知', content: 'Extensions', url: '/ios/' }
  ]) }))
  await search.fetchData()
  assert.equal(search.datas[0].title, 'HTML 里的 &lt; 和 &amp;copy;')
  // Escaped once for the page, so the result reads exactly like the post's own heading.
  assert.match(search.getResultItems(['entities'])[0].item, /<span class="search-result-title">HTML 里的 &amp;lt; 和 &amp;amp;copy;<\/span>/)
  assert.match(search.getResultItems(['&lt;'])[0].item, /HTML 里的 <mark class="search-keyword">&amp;lt;<\/mark> 和/)
  assert.match(search.getResultItems(['代理'])[0].item, /iOS 扩展&amp;<mark class="search-keyword">代理<\/mark>&amp;通知/)
})

test('search matches any letter case and highlights the original text', async () => {
  const { search } = searchFixture(async () => ({ ok: true, text: async () => JSON.stringify([
    { title: 'Flutter Gradient', content: 'Build a LinearGradient in Flutter', url: '/flutter/' },
    { title: 'Go', content: 'Goroutines', url: '/go/' }
  ]) }))
  await search.fetchData()
  assert.equal(search.datas[0].titleLc, 'flutter gradient')
  const results = search.getResultItems(['GRADIENT'])
  assert.equal(results.length, 1)
  assert.match(results[0].item, /<mark class="search-keyword">Gradient<\/mark>/)
  assert.match(results[0].item, /Linear<mark class="search-keyword">Gradient<\/mark>/)
  assert.equal(results[0].includedCount, 1)
})

test('lower-casing that changes length (İ) neither hangs the search nor shifts highlights', async () => {
  const { search, query } = searchFixture(async () => ({ ok: true, text: async () => JSON.stringify([
    { title: 'İzmir notes', content: 'İİİ abc', url: '/izmir/' },
    { title: 'Trip', content: 'Visit İstanbul now', url: '/trip/' }
  ]) }))
  await search.fetchData()
  assert.equal(search.datas[0].contentLc.length, search.datas[0].content.length)
  assert.equal(query(['abc']).length, 1)
  const [trip] = query(['İSTANBUL'])
  assert.match(trip.item, /Visit <mark class="search-keyword">İstanbul<\/mark> now/)
  assert.match(query(['izmir'])[0].item, /<mark class="search-keyword">İzmir<\/mark> notes/)
})

// The whole of local-search.js on a page with an 11px classic scrollbar. With `gutter`, scrollbar-gutter
// keeps its space while search is open; without it the root widens and the body is padded instead.
function searchPage({ gutter = true, languages = {}, index = null } = {}) {
  const time = clock()
  const style = () => {
    const custom = new Map()
    return { overflow: '', scrollbarGutter: '', paddingRight: '', setProperty: (name, value) => custom.set(name, value), removeProperty: name => custom.delete(name), getPropertyValue: name => custom.get(name) || '' }
  }
  const element = (extra = {}) => eventTarget(Object.assign({
    classList: classList(),
    style: style(),
    attributes: {},
    setAttribute(key, value) { this.attributes[key] = String(value) },
    removeAttribute(key) { delete this.attributes[key] },
    hasAttribute(key) { return key in this.attributes },
    focus() { document.activeElement = this },
    getClientRects() { return [{ width: 1, height: 1 }] },
    querySelectorAll() { return [] },
    contains() { return false },
    value: '',
    closest: () => null
  }, extra))
  const root = element({ getBoundingClientRect: () => ({ width: gutter || root.style.overflow !== 'hidden' ? 1269 : 1280 }) })
  const body = element({ children: [] })
  const paint = { color: 'rgb(255, 255, 255)' }
  const nodes = {}
  for (const selector of ['#local-search-input input', '#local-search-stats-wrap', '#search-mask', '#local-search .search-dialog', '#loading-database', '#search-error', '#search-button > .search', '#local-search .search-close-button', '#search-retry']) nodes[selector] = element()
  const hits = []
  const results = element()
  Object.defineProperties(results, {
    textContent: {
      get() { return this._text || '' },
      set(value) {
        this._text = String(value)
        hits.length = 0
      }
    },
    innerHTML: {
      get() { return this._html || '' },
      set(html) {
        this._html = String(html)
        hits.length = 0
        const pattern = /<a href="([^"]*)"/g
        let match
        while ((match = pattern.exec(this._html))) {
          const href = match[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"')
          hits.push(element({
            href,
            getClientRects() { return this.hidden ? [] : [{ width: 10, height: 10 }] }
          }))
        }
      }
    }
  })
  results.querySelectorAll = selector => selector === 'a[href]' ? hits.slice() : []
  results.contains = node => hits.includes(node)
  nodes['#local-search-results'] = results
  const input = nodes['#local-search-input input']
  const document = eventTarget({ documentElement: root, body, activeElement: null, readyState: 'complete', querySelector: selector => nodes[selector] || null, getElementById: id => nodes['#' + id] || null })
  const window = eventTarget({ innerWidth: 1280, dispatchEvent: event => window.emit(event.type, event) })
  vm.runInNewContext(read('source/js/search/local-search.js'), {
    ...time.globals,
    document,
    window,
    location: { href: 'https://example.test/', origin: 'https://example.test' },
    GLOBAL_CONFIG: { localSearch: { path: index ? '/search.json' : '/search.xml', top_n_per_article: 1, languages, preload: false } },
    // The body reports the colour of the theme on screen; the dialog's exit animation takes no time.
    getComputedStyle: el => el === body ? { backgroundColor: paint.color } : { animationDuration: '0s' },
    fetch: index ? async () => ({ ok: true, text: async () => JSON.stringify(index) }) : () => new Promise(() => {}),
    AbortController,
    Event,
    URL
  })
  return {
    root,
    body,
    paint,
    input,
    results,
    active: () => document.activeElement,
    key: event => {
      let prevented = false
      document.emit('keydown', Object.assign({ keyCode: 0, isComposing: false }, event, {
        preventDefault() { prevented = true }
      }))
      return prevented
    },
    redraw: () => window.dispatchEvent({ type: 'search:loaded' }),
    load: () => new Promise(resolve => window.addEventListener('search:loaded', resolve)),
    pagePaint: () => root.style.getPropertyValue('--toybox-page-paint'),
    changeMode: color => { paint.color = color; document.emit('toybox:color-mode-change') },
    open: () => nodes['#search-button > .search'].emit('click'),
    close: () => { nodes['#local-search .search-close-button'].emit('click'); time.advance(50) }
  }
}

test('the kept scrollbar gutter takes the new page colour when the colour mode changes under search', () => {
  const page = searchPage()
  page.open()
  assert.ok(page.root.classList.contains('toybox-gutter-paint'))
  assert.equal(page.pagePaint(), 'rgb(255, 255, 255)')
  // The system theme under auto, another tab or a back/forward cache restore turns the page dark.
  page.changeMode('rgb(36, 42, 49)')
  assert.equal(page.pagePaint(), 'rgb(36, 42, 49)')
  page.close()
  assert.equal(page.root.classList.contains('toybox-gutter-paint'), false)
  assert.equal(page.pagePaint(), '')
  // Closed, nothing is painted.
  page.changeMode('rgb(255, 255, 255)')
  assert.equal(page.pagePaint(), '')

  // A padded body has no gutter to paint.
  const padded = searchPage({ gutter: false })
  padded.open()
  assert.equal(padded.body.style.paddingRight, '11px')
  padded.changeMode('rgb(36, 42, 49)')
  assert.equal(padded.root.classList.contains('toybox-gutter-paint'), false)
  assert.equal(padded.pagePaint(), '')
})

test('arrow keys walk visible search results and a redraw keeps the focused hit', async () => {
  const page = searchPage({
    languages: { hits_empty: 'empty ${query}', hits_stats: '${hits} results' },
    index: [
      { title: 'Alpha post', content: 'alpha words here', url: '/alpha/' },
      { title: 'Beta post', content: 'beta words here', url: '/beta/' }
    ]
  })
  const pathnames = () => page.results.querySelectorAll('a[href]').map(link => new URL(link.href).pathname)
  page.input.value = 'words'
  const loaded = page.load()
  page.open()
  await loaded
  assert.deepEqual(pathnames(), ['/beta/', '/alpha/'])
  assert.equal(page.active(), page.input)
  page.redraw()
  assert.equal(page.active(), page.input)
  assert.deepEqual(pathnames(), ['/beta/', '/alpha/'])

  for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
    assert.equal(page.key({ key: 'ArrowDown', [modifier]: true }), false, modifier)
    assert.equal(page.active(), page.input)
  }
  assert.equal(page.key({ key: 'ArrowDown', isComposing: true }), false)
  assert.equal(page.key({ key: 'ArrowDown', keyCode: 229 }), false)
  assert.equal(page.key({ key: 'Enter' }), false)
  assert.equal(page.key({ key: 'ArrowUp' }), false)
  assert.equal(page.active(), page.input)

  assert.equal(page.key({ key: 'ArrowDown' }), true)
  assert.equal(page.active().href, page.results.querySelectorAll('a[href]')[0].href)
  assert.equal(page.key({ key: 'Enter' }), false)
  assert.equal(page.key({ key: 'ArrowDown', metaKey: true }), false)
  assert.equal(page.active().href, page.results.querySelectorAll('a[href]')[0].href)
  assert.equal(page.key({ key: 'ArrowDown' }), true)
  assert.equal(page.active().href, page.results.querySelectorAll('a[href]')[1].href)
  assert.equal(page.key({ key: 'ArrowDown' }), false)
  assert.equal(page.active().href, page.results.querySelectorAll('a[href]')[1].href)
  assert.equal(page.key({ key: 'ArrowUp' }), true)
  assert.equal(page.active().href, page.results.querySelectorAll('a[href]')[0].href)
  assert.equal(page.key({ key: 'ArrowUp' }), true)
  assert.equal(page.active(), page.input)

  // A hit that paints nothing is not a stop. Up from the first visible hit returns to the input.
  page.results.querySelectorAll('a[href]')[0].hidden = true
  assert.equal(page.key({ key: 'ArrowDown' }), true)
  assert.equal(new URL(page.active().href).pathname, '/alpha/')
  assert.equal(page.key({ key: 'ArrowUp' }), true)
  assert.equal(page.active(), page.input)
  assert.equal(page.key({ key: 'ArrowDown' }), true)
  const focused = page.active()
  page.redraw()
  assert.notEqual(page.active(), focused)
  assert.equal(page.active().href, focused.href)
  assert.equal(page.results.contains(page.active()), true)

  page.input.value = 'beta'
  page.redraw()
  assert.equal(page.active(), page.input)
  assert.deepEqual(pathnames(), ['/beta/'])

  page.input.value = 'missing'
  page.redraw()
  assert.equal(pathnames().length, 0)
  assert.equal(page.active(), page.input)
  assert.equal(page.key({ key: 'ArrowDown' }), false)
  assert.equal(page.key({ key: 'ArrowUp' }), false)
  assert.equal(page.active(), page.input)
})
