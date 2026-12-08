'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const vm = require('node:vm')
const { compile, evaluate, loadHexo, read, section } = require('./helpers')

const utilsSource = read('source/js/utils.js')

function createUtils(globals = {}) {
  const appended = []
  const listeners = {}
  const element = tagName => ({
    tagName: tagName.toUpperCase(),
    attributes: {},
    children: [],
    setAttribute(name, value) { this.attributes[name] = value },
    appendChild(child) { this.children.push(child); child.parentNode = this },
    remove() { this.removed = true }
  })
  const document = {
    readyState: 'complete',
    head: { appendChild: ele => appended.push(ele) },
    createElement: element,
    querySelectorAll: () => [],
    addEventListener(type, listener) { (listeners[type] = listeners[type] || []).push(listener) }
  }
  const context = Object.assign({ document, GLOBAL_CONFIG: {} }, globals)
  context.window = context
  vm.runInNewContext(utilsSource + '\nthis.btf = btf', context)
  return { appended, btf: context.btf, context, element, listeners }
}

test('loadScript and loadCSS fetch each URL once and settle instead of throwing', async () => {
  const { appended, btf } = createUtils()
  const first = btf.loadScript('https://cdn.example/a.js')
  assert.equal(btf.loadScript('https://cdn.example/a.js'), first)
  assert.equal(appended.length, 1)
  assert.equal(appended[0].tagName, 'SCRIPT')
  assert.equal(appended[0].src, 'https://cdn.example/a.js')
  assert.equal(appended[0].async, true)
  appended[0].onload()
  await first

  const css = btf.loadCSS('https://cdn.example/a.css')
  assert.equal(appended[1].rel, 'stylesheet')
  assert.equal(appended[1].href, 'https://cdn.example/a.css')
  appended[1].onerror()
  await assert.rejects(css, /Failed to load https:\/\/cdn\.example\/a\.css/)
  assert.equal(appended[1].removed, true)

  // a failed URL is forgotten, so it can be retried later
  btf.loadCSS('https://cdn.example/a.css')
  assert.equal(appended.length, 3)
})

function lightboxImages(element, count) {
  return Array.from({ length: count }, (_, index) => {
    const parent = element('p')
    const img = { dataset: { lazySrc: `/img/${index}.png` }, src: 'data:image/gif;base64,', title: '', alt: `Shot ${index}`, parentNode: parent }
    parent.insertBefore = (wrapper, child) => { child.parentNode = wrapper }
    return img
  })
}

test('lightbox loads Fancybox only for pages with images and binds it once', async () => {
  const binds = []
  const lightbox = { css: 'https://cdn.example/fancybox.css', js: 'https://cdn.example/fancybox.js' }
  const { appended, btf, element } = createUtils({ GLOBAL_CONFIG: { lightbox }, Fancybox: { bind: (...args) => binds.push(args) } })

  btf.loadLightbox([])
  assert.equal(appended.length, 0)
  assert.equal(btf.lightboxReady, undefined)

  const images = lightboxImages(element, 2)
  btf.loadLightbox(images)
  btf.loadLightbox(images)
  assert.deepEqual(appended.map(ele => ele.tagName), ['LINK', 'SCRIPT'])
  assert.equal(images[0].parentNode.tagName, 'A')
  assert.equal(images[0].parentNode.attributes.href, '/img/0.png')
  assert.equal(images[1].parentNode.attributes['data-caption'], 'Shot 1')

  appended.forEach(ele => ele.onload())
  await btf.lightboxReady
  assert.equal(binds.length, 1)
  assert.equal(binds[0][0], '[data-fancybox]')
})

test('an image clicked while Fancybox is loading opens in the lightbox once it is ready', async () => {
  const lightbox = { css: 'https://cdn.example/fancybox.css', js: 'https://cdn.example/fancybox.js' }
  const { appended, btf, element, listeners } = createUtils({ GLOBAL_CONFIG: { lightbox }, Fancybox: { bind() {} } })
  const images = lightboxImages(element, 1)
  btf.loadLightbox(images)
  const link = images[0].parentNode
  const opened = []
  link.click = () => opened.push(link.attributes.href)
  let prevented = 0
  const click = (extra = {}) => listeners.click.forEach(listener => listener(Object.assign({
    button: 0,
    target: { closest: selector => selector === 'a[data-fancybox]' ? link : null },
    preventDefault() { prevented++ }
  }, extra)))

  click({ metaKey: true })
  assert.equal(prevented, 0, 'modified clicks keep their browser behaviour')
  click()
  assert.equal(prevented, 1, 'an early click does not leave the article')
  assert.deepEqual(opened, [])

  appended.forEach(ele => ele.onload())
  await btf.lightboxReady
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(opened, ['/img/0.png'], 'the held click is replayed into Fancybox')

  click()
  assert.equal(prevented, 1, 'clicks pass straight to Fancybox once it is bound')
})

test('lightbox degrades to plain image links when Fancybox cannot load', async () => {
  const lightbox = { css: 'https://cdn.example/fancybox.css', js: 'https://cdn.example/fancybox.js' }
  const { appended, btf, element } = createUtils({ GLOBAL_CONFIG: { lightbox } })
  const images = lightboxImages(element, 1)
  assert.doesNotThrow(() => btf.loadLightbox(images))
  appended[1].onerror()
  appended[0].onload()
  await btf.lightboxReady
  assert.equal(images[0].parentNode.attributes['data-fancybox'], 'gallery')

  const disabled = createUtils({ GLOBAL_CONFIG: { lightbox: null } })
  disabled.btf.loadLightbox(lightboxImages(disabled.element, 1))
  assert.equal(disabled.appended.length, 0)
})

test('images rely on native lazy loading: no lazy-load script, options, fallback or blur ship', () => {
  assert.equal(createUtils().btf.lazyloadFallback, undefined)
  assert.doesNotMatch(read('source/js/main.js'), /lazyLoadOptions|LazyLoad::Initialized|islazyload/)
  assert.doesNotMatch(read('layout/includes/head/config.pug'), /islazyload/)
  assert.doesNotMatch(read('source/css/_global/index.styl'), /data-lazy-src/)
  assert.doesNotMatch(read('_config.yml'), /vanilla-lazyload/)
})

test('the lightbox still opens the full image for pages cached with data-lazy-src', () => {
  const lightbox = { css: 'https://cdn.example/fancybox.css', js: 'https://cdn.example/fancybox.js' }
  const { btf, element } = createUtils({ GLOBAL_CONFIG: { lightbox } })
  const [cached, current] = lightboxImages(element, 2)
  delete current.dataset.lazySrc
  current.src = '/img/current.png'
  btf.loadLightbox([cached, current])
  assert.equal(cached.parentNode.attributes.href, '/img/0.png')
  assert.equal(current.parentNode.attributes.href, '/img/current.png')
})

test('contents and anchors tolerate pages that enable the TOC without rendering #card-toc', () => {
  const source = section('source/js/main.js', '  const scrollFnToDo = function () {', '  const rightSideFn = {')
  const listeners = []
  const article = { querySelectorAll: () => [] }
  const run = isAnchor => {
    const context = {
      GLOBAL_CONFIG: { isAnchor, percent: { toc: true } },
      GLOBAL_CONFIG_SITE: { isToc: true },
      document: { getElementById: id => id === 'article-container' ? article : null },
      btf: { throttle: fn => fn, getScrollPercent: () => { throw new Error('no TOC percentage to update') } }
    }
    context.window = Object.assign(context, { scrollY: 120, addEventListener: (type, fn) => listeners.push([type, fn]) })
    evaluate(source, context, 'scrollFnToDo()')
    return context
  }

  assert.equal(run(false).mobileToc, undefined)
  assert.equal(listeners.length, 0)
  const withAnchor = run(true)
  assert.equal(withAnchor.mobileToc, undefined)
  assert.doesNotThrow(() => withAnchor.tocScrollFn())
})

test('rightside visibility follows scroll state without probing computed styles', () => {
  const writes = []
  const classes = new Set()
  const rightside = { style: { set cssText(value) { writes.push(value) } } }
  const header = { classList: { contains: name => classes.has(name), add: (...names) => names.forEach(name => classes.add(name)), remove: (...names) => names.forEach(name => classes.delete(name)) } }
  let onScroll
  const context = {
    GLOBAL_CONFIG: { percent: { rightside: false } },
    document: { body: { scrollHeight: 4000 }, documentElement: { scrollTop: 0 }, getElementById: id => ({ rightside, 'page-header': header })[id] },
    btf: { throttle: fn => fn },
    innerHeight: 800,
    scrollY: 0,
    addEventListener: (type, fn) => { onScroll = fn },
    getComputedStyle: () => { throw new Error('scroll ticks must not force style recalculation') }
  }
  context.window = context
  evaluate(section('source/js/main.js', '  const scrollFn = function () {', '  /**\n  * toc,anchor'), context, 'scrollFn()')

  const scrollTo = top => { context.scrollY = top; onScroll() }
  scrollTo(300)
  scrollTo(600)
  assert.deepEqual(writes, ['opacity: 0.8; transform: translateX(-58px)'])
  assert.ok(classes.has('nav-fixed'))
  scrollTo(0)
  assert.equal(writes.at(-1), "opacity: ''; transform: ''")
  assert.equal(classes.has('nav-fixed'), false)
  scrollTo(300)
  assert.equal(writes.length, 3)
  assert.equal(writes.at(-1), 'opacity: 0.8; transform: translateX(-58px)')
})

const renderConfigScript = compile('layout/includes/head/config.pug')
const { helpers: runtimeHelpers } = loadHexo('scripts/helpers/runtime-config.js')

function configTheme (extra) {
  return Object.assign({
    local_search: { enable: true, preload: true, top_n_per_article: 1, unescape: false },
    toybox: { settings: { locale: { default: 'en' } } },
    fancybox: true,
    asset: { fancybox: 'https://cdn.example/fancybox.js', fancybox_css: 'https://cdn.example/fancybox.css' },
    post_meta: { page: { date_format: 'date' }, post: { date_format: 'relative' } },
    lazyload: { enable: true },
    anchor: { auto_update: false },
    photofigcaption: false,
    toc: { scroll_percent: true },
    rightside_scroll_percent: false,
    highlight_copy: true,
    highlight_lang: true,
    highlight_height_limit: false,
    highlight_shrink: false
  }, extra)
}

// head/config.pug with the theme's real helpers; returns the inline script and the context it ran in.
function runConfigScript ({ theme = configTheme(), config = { root: '/', search: { path: 'search.json' } }, page = {}, text = key => key, title = '' } = {}) {
  const context = { theme, config, page }
  const html = renderConfigScript({
    theme,
    config,
    page,
    pageTitle: title,
    showToc: true,
    is_post: () => false,
    _p: text,
    toybox_asset: value => value,
    toybox_highlighter: () => runtimeHelpers.toybox_highlighter.call(context),
    toybox_locale: () => runtimeHelpers.toybox_locale.call(context)
  })
  const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'))
  const sandbox = { window: {} }
  vm.runInNewContext(script, sandbox)
  return { html, sandbox, config: sandbox.window.GLOBAL_CONFIG }
}

test('inline GLOBAL_CONFIG survives quotes, backslashes and closing script tags', () => {
  const hostile = 'It\'s "quoted" \\ </script><script>alert(1)</script>'
  const { html, sandbox: context, config } = runConfigScript({
    config: { root: '/blog/', search: { path: 'search.json' }, highlight: { enable: true } },
    text: () => hostile,
    title: hostile
  })

  assert.equal((html.match(/<\/script>/g) || []).length, 1)
  assert.equal(config.root, '/blog/')
  assert.equal(config.copy.success, hostile)
  assert.equal(config.dateSuffix.month, hostile)
  assert.equal(config.localSearch.languages.hits_empty, hostile)
  assert.equal(config.toybox.locale, 'en')
  assert.deepEqual({ ...config.lightbox }, { css: 'https://cdn.example/fancybox.css', js: 'https://cdn.example/fancybox.js' })
  assert.equal(config.highlight.plugin, 'highlightjs')
  for (const key of ['Snackbar', 'copyright', 'noticeOutdate', 'runtime', 'source', 'autoDarkmode']) assert.equal(key in config, false, key)
  assert.deepEqual({ ...context.GLOBAL_CONFIG_SITE }, { title: hostile, isPost: false, isHighlightShrink: false, isToc: true })
})

test('the code-block toolbar follows syntax_highlighter on Hexo 7+ and the enable switches before it', () => {
  const plugin = config => {
    const { highlight } = runConfigScript({ config: Object.assign({ root: '/', search: { path: 'search.json' } }, config) }).config
    return highlight ? highlight.plugin : null
  }
  // Hexo 5/6
  assert.equal(plugin({ highlight: { enable: true, line_number: true }, prismjs: { enable: false } }), 'highlightjs')
  assert.equal(plugin({ highlight: { enable: false }, prismjs: { enable: true } }), 'prismjs')
  assert.equal(plugin({ highlight: { enable: true }, prismjs: { enable: true } }), 'highlightjs')
  assert.equal(plugin({ highlight: { enable: false }, prismjs: { enable: false } }), null)
  // Hexo 7+: always defines syntax_highlighter and ignores leftover enable switches
  assert.equal(plugin({ syntax_highlighter: 'highlight.js', highlight: { line_number: true }, prismjs: {} }), 'highlightjs')
  assert.equal(plugin({ syntax_highlighter: 'prismjs', highlight: { enable: true }, prismjs: { line_number: true } }), 'prismjs')
  assert.equal(plugin({ syntax_highlighter: '', highlight: { enable: true } }), null)
  assert.equal(plugin({ syntax_highlighter: null, prismjs: { enable: true } }), null)
  assert.equal(plugin({}), null)
})

test('local search without hexo-generator-searchdb still renders pages and warns once per run', () => {
  let rendered
  assert.doesNotThrow(() => { rendered = runConfigScript({ config: { root: '/blog/' } }).config })
  assert.equal(rendered.localSearch.path, '/blog/search.json')
  const cdn = runConfigScript({ theme: configTheme({ local_search: { enable: true, CDN: 'https://cdn.example/search.xml' } }), config: { root: '/' } })
  assert.equal(cdn.config.localSearch.path, 'https://cdn.example/search.xml')

  const warnings = (theme, config) => {
    const messages = []
    const { filters } = loadHexo('scripts/events/local-search.js', { theme: { config: theme }, config, log: { warn: message => messages.push(message) } })
    filters.before_generate()
    filters.before_generate()
    return messages
  }
  const missing = warnings({ local_search: { enable: true } }, {})
  assert.equal(missing.length, 1)
  assert.match(missing[0], /hexo-generator-searchdb/)
  assert.deepEqual(warnings({ local_search: { enable: true } }, { search: { path: 'search.json' } }), [])
  assert.deepEqual(warnings({ local_search: { enable: true, CDN: 'https://cdn.example/search.xml' } }, {}), [])
  assert.deepEqual(warnings({ local_search: { enable: false } }, {}), [])
})

test('the runtime UI language defaults to the site language unless the theme sets one', () => {
  const locale = (language, configured, page = {}) => runConfigScript({
    theme: configTheme({ toybox: { settings: { locale: { default: configured } } } }),
    config: { root: '/', search: { path: 'search.json' }, language },
    page
  }).config.toybox.locale

  assert.equal(locale('en'), 'en')
  assert.equal(locale('en-US'), 'en')
  assert.equal(locale(['en', 'zh-CN']), 'en')
  assert.equal(locale('zh-CN'), 'zh-CN')
  assert.equal(locale('zh'), 'zh-CN')
  assert.equal(locale('zh-TW'), 'zh-TW')
  assert.equal(locale('zh-HK'), 'zh-TW')
  assert.equal(locale(['ja', 'zh-Hant']), 'zh-TW', 'the first site language with a dictionary')
  assert.equal(locale('ja'), 'en', 'languages without a dictionary get English, like server strings')
  assert.equal(locale(undefined), 'en')
  assert.equal(locale('en', undefined, { lang: 'zh-TW' }), 'zh-TW', 'the page language comes first')
  assert.equal(locale('en', 'zh-CN'), 'zh-CN', 'an explicit default wins')
  assert.equal(locale('en', 'zh_tw'), 'zh-TW')
  assert.equal(locale('zh-CN', 'fr'), 'zh-CN', 'an unusable default falls back to the site language')
})

test('theme scripts load in dependency order, third-party scripts never block init, home-only scripts stay on home', () => {
  const render = compile('layout/includes/additional-js.pug')
  const page = home => render({
    theme: {
      asset: { utils: '/js/utils.js', main: '/js/main.js', busuanzi: '//busuanzi.example/b.js' },
      lazyload: { enable: true },
      busuanzi: {},
      local_search: { enable: false }
    },
    toybox_asset: value => value,
    is_home: () => home,
    is_post: () => !home,
    toyboxCollectionView: false
  })

  const homeHtml = page(true)
  const postHtml = page(false)
  // The article share widget is included by post.pug, after the article.
  const shareHtml = compile('layout/includes/third-party/share/share-js.pug')({
    page: {},
    theme: { avatar: { img: '/img/avatar.png' }, sharejs: { sites: 'qq' }, asset: { sharejs_css: 'https://cdn.example/share.css', sharejs: 'https://cdn.example/share.js' } },
    full_url_for: value => 'https://example.com' + value,
    toybox_asset: value => value
  })
  const shareScript = shareHtml.match(/<script async(?:="async")? src="https:\/\/cdn\.example\/share\.js" onload="([^"]*)"><\/script>/)
  assert.ok(shareScript, shareHtml)
  // Run late, share.js would wait for window load: the buttons are built as soon as it runs.
  const onload = shareScript[1].replace(/&amp;/g, '&')
  const built = []
  const loaded = { socialShare: selector => built.push(selector) }
  loaded.window = loaded
  vm.runInNewContext(onload, loaded)
  assert.deepEqual(built, ['.social-share'])
  // A share script that failed to define socialShare leaves the page alone.
  const failed = {}
  failed.window = failed
  assert.doesNotThrow(() => vm.runInNewContext(onload, failed))
  // Settings before the reading save, the save before the sprites, the sprites before the controls.
  assert.match(homeHtml, /\/js\/utils\.js[\s\S]*\/js\/main\.js[\s\S]*toybox-settings\.js[\s\S]*toybox-save\.js[\s\S]*pixel-particles\.js[\s\S]*pixel-anim-toggle\.js/)
  assert.match(homeHtml, /\/js\/cartridge-tilt\.js/)
  assert.doesNotMatch(postHtml, /cartridge-tilt/)
  for (const html of [homeHtml, postHtml, shareHtml]) {
    assert.doesNotMatch(html, /fancybox|lazyload|pixel-sprite-assets|typed|subtitle/i)
    // DOMContentLoaded, where theme init runs, waits for sync and defer scripts: no CDN script may be either.
    const external = html.match(/<script\b[^>]*\ssrc="(?:https?:)?\/\/[^>]*>/g) || []
    external.forEach(tag => assert.match(tag, /\sasync\b/, tag))
    assert.doesNotMatch(html, /\sdefer\b/)
  }
})

test('busuanzi loads only on articles that show page views, and a missing count stops spinning', () => {
  const locals = (post, busuanzi) => ({
    theme: { asset: { utils: '/js/utils.js', main: '/js/main.js', busuanzi: '//busuanzi.example/b.js' }, busuanzi, local_search: { enable: false } },
    toybox_asset: value => value,
    is_home: () => !post,
    is_post: () => post,
    toyboxCollectionView: false
  })
  const scripts = compile('layout/includes/additional-js.pug')
  const preconnect = compile('layout/includes/head/preconnect.pug')
  const all = { site_uv: true, site_pv: true, page_pv: true }
  // No template renders the site counters, so they no longer pull busuanzi into every page.
  for (const options of [locals(false, all), locals(true, { site_uv: true, site_pv: true })]) {
    assert.doesNotMatch(scripts(options), /busuanzi|toyboxPagePvFallback/)
    assert.doesNotMatch(preconnect(options), /busuanzi/)
  }
  assert.match(preconnect(locals(true, all)), /<link rel="preconnect" href="https:\/\/busuanzi\.ibruce\.info"\/?>/)
  const post = scripts(locals(true, all))
  assert.match(post, /<script async(="async")? src="\/\/busuanzi\.example\/b\.js" onerror="toyboxPagePvFallback\(\)"><\/script>/)

  // The JSONP may never call back: '--' after 8s or on error, but never over a count that arrived.
  const fallback = post.split('<script>').map(part => part.split('</script>')[0]).find(code => code.includes('function toyboxPagePvFallback'))
  const value = { textContent: '' }
  const timers = []
  const context = { document: { getElementById: id => id === 'busuanzi_value_page_pv' ? value : null }, setTimeout: (callback, delay) => timers.push({ callback, delay }) }
  vm.runInNewContext(fallback, context)
  assert.deepEqual(timers.map(timer => timer.delay), [8000])
  assert.equal(value.textContent, '')
  timers[0].callback()
  assert.equal(value.textContent, '--')
  value.textContent = '1024'
  context.toyboxPagePvFallback()
  assert.equal(value.textContent, '1024')
  context.document.getElementById = () => null
  assert.doesNotThrow(() => context.toyboxPagePvFallback())
})
