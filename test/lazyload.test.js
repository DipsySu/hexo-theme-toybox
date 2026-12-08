'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const stylus = require('stylus')
const yaml = require('js-yaml')
const { compile, file, loadHexo, read } = require('./helpers')

const createFilter = (field = 'site', enable = true) => loadHexo('scripts/filters/post_lazyload.js', { theme: { config: { lazyload: { enable, field } } } }).filters
const LAZY = ' loading="lazy" decoding="async"'

test('lazy loading never crosses an image without src into the next script or image', () => {
  const filter = createFilter()['after_render:html']
  const empty = '<img class="toybox-resume-cover" hidden alt="">'
  const script = '<script src="/js/utils.js"></script>'
  assert.equal(filter(empty + script + '<img src="/cover.png">'), empty + script + `<img${LAZY} src="/cover.png">`)
})

test('images keep their real src and never get a placeholder', () => {
  const filter = createFilter()['after_render:html']
  const result = filter('<p><img src="/a.jpg" alt="A"><IMG SRC="/b.jpg"/></p>')
  assert.equal(result, `<p><img${LAZY} src="/a.jpg" alt="A"><IMG${LAZY} SRC="/b.jpg"/></p>`)
  assert.doesNotMatch(result, /data-lazy-src|data:image/)
})

test('image attributes containing src text and angle brackets are preserved', () => {
  const filter = createFilter()['after_render:html']
  const result = filter('<img alt="a > b src=x"\n src="/image.jpg"><img data-src="/deferred.jpg">')
  assert.equal(result, `<img${LAZY} alt="a > b src=x"\n src="/image.jpg"><img data-src="/deferred.jpg">`)
})

test('an image that sets its own decoding only gains loading', () => {
  const filter = createFilter()['after_render:html']
  assert.equal(filter('<img decoding="sync" src="/chart.png">'), '<img loading="lazy" decoding="sync" src="/chart.png">')
})

test('post-only lazy loading leaves the site filter unchanged, and disabling it leaves both alone', () => {
  const source = '<p><img src="/article.png"></p>'
  const filters = createFilter('post')
  assert.equal(filters['after_render:html'](source), undefined)
  assert.equal(filters.after_post_render({ content: source }).content, `<p><img${LAZY} src="/article.png"></p>`)
  const disabled = createFilter('site', false)
  assert.equal(disabled['after_render:html'](source), undefined)
  assert.equal(disabled.after_post_render({ content: source }), undefined)
})

test('images that choose native loading or opt out are left unchanged', () => {
  const filter = createFilter()['after_render:html']
  const native = '<img src="/ledger.jpg" alt="" loading="lazy" decoding="async">'
  const eager = '<img class="post-bg" src="/cover.jpg" loading=\'eager\' fetchpriority="high">'
  const optOut = '<img class="site-icon" src="/logo.png" data-no-lazy="data-no-lazy"/><img src="/avatar.png" data-no-lazy>'
  assert.equal(filter(native + eager + optOut), native + eager + optOut)
})

test('opt-out markers inside quoted values or longer attribute names do not count', () => {
  const filter = createFilter()['after_render:html']
  const result = filter('<img alt="loading=lazy data-no-lazy" src="/a.jpg"><img data-loading="x" data-no-lazy-later src="/b.jpg">')
  assert.equal(result, `<img${LAZY} alt="loading=lazy data-no-lazy" src="/a.jpg"><img${LAZY} data-loading="x" data-no-lazy-later src="/b.jpg">`)
})

test('the article sleeve cover loads with the page and the filter leaves it alone', () => {
  const html = compile('layout/includes/header/post-info.pug')({
    page: { title: 'T', cover: '/img/sleeve.jpg', cover_type: 'img', categories: { data: [] } },
    theme: { post_edit: {}, post_meta: { post: {} }, wordcount: {}, busuanzi: {} },
    toybox_cover: page => page.cover,
    url_for: value => value,
    _p: key => key
  })
  const sleeve = html.match(/<img class="pixel-article-sleeve-art"[^>]*>/)[0]
  assert.match(sleeve, /src="\/img\/sleeve\.jpg"/)
  assert.match(sleeve, /loading="eager"/)
  // Plain eager loading, without decoding or priority hints.
  assert.doesNotMatch(sleeve, /decoding=|fetchpriority=/)
  assert.equal(createFilter()['after_render:html'](sleeve), sleeve)
})

test('the 404 image loads with the page and only the bundled pixel avatar is scaled as pixel art', () => {
  const render = compile('layout/includes/404.pug')
  const image = theme => render({
    theme: Object.assign({ error_404: {}, error_img: { post_page: '/img/avatar-pixel.png' } }, theme),
    url_for: value => value,
    toybox_text: key => key,
    _p: key => key
  }).match(/<img[^>]*>/)[0]
  const avatar = image({})
  assert.match(avatar, /src="\/img\/avatar-pixel\.png"/)
  assert.match(avatar, /class="is-pixel-art"/)
  assert.match(avatar, /data-no-lazy/)
  assert.equal(createFilter()['after_render:html'](avatar), avatar)
  // A site's own picture, for the 404 page or for broken post images, is no pixel art.
  for (const theme of [{ error_404: { background: '/img/lost.jpg' } }, { error_img: { post_page: '/img/broken.jpg' } }]) {
    const own = image(theme)
    assert.doesNotMatch(own, /class=/)
    assert.match(own, /data-no-lazy/)
  }

  const config = yaml.load(read('_config.yml'))
  const css = stylus("@import '_variables'\n@import '_global/function'\n@import '_page/404'\n")
    .set('filename', file('source/css/error-page.styl'))
    .set('compress', true)
    .define('hexo-config', data => data.val.split('.').reduce((value, key) => value == null ? value : value[key], config))
    .render()
  const rule = selector => (css.match(new RegExp(`(?:^|\\})${selector.replace(/\./g, '\\.')}\\{([^}]*)\\}`)) || [])[1]
  const base = rule('.error404 #error-wrap .error-content .error-img img')
  const pixel = rule('.error404 #error-wrap .error-content .error-img img.is-pixel-art')
  assert.match(base, /object-fit:cover/)
  assert.match(pixel, /object-fit:contain/)
  assert.match(pixel, /image-rendering:pixelated/)
  assert.match(pixel, /background:transparent/)
  // Contain and nearest-neighbour scaling come from the avatar's own rule only.
  assert.equal(css.match(/image-rendering:pixelated|object-fit:contain/g).length, 2)
})
