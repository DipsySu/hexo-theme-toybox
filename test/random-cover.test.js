'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { compile, loadHexo } = require('./helpers')

function loadFilter(defaultCover, postAssetFolder = false, homeCovers = []) {
  return loadHexo('scripts/filters/random_cover.js', {
    config: { post_asset_folder: postAssetFolder },
    theme: { config: { cover: { default_cover: defaultCover }, toybox: { home: { fallback_covers: homeCovers } } } }
  }).filters.before_post_render
}

test('chooses the same fallback cover for the same post identity', () => {
  const covers = ['/img/fallback-a.jpg', '/img/fallback-b.jpg', '/img/fallback-c.jpg']
  const applyCover = loadFilter(covers)
  const first = applyCover({ path: '2026/stable-post/', title: 'Stable post' })
  const second = applyCover({ path: '2026/stable-post/', title: 'Stable post' })

  assert.equal(first.cover, second.cover)
  assert.equal(covers.includes(first.cover), true)
  assert.equal(first.toybox_cover_source, 'fallback')
  assert.equal(second.toybox_cover_source, 'fallback')

  const firstCover = first.cover
  const incremental = applyCover(first)
  assert.equal(incremental.cover, firstCover)
  assert.equal(incremental.cover_type, 'img')
  assert.equal(incremental.toybox_cover_source, 'fallback')
})

test('preserves explicit and disabled post covers', () => {
  const applyCover = loadFilter(['/img/fallback.jpg'])
  const explicit = applyCover({ path: 'explicit/', cover: '/img/custom.jpg' })
  const disabled = applyCover({ path: 'disabled/', cover: false })

  assert.equal(explicit.cover, '/img/custom.jpg')
  assert.equal(explicit.cover_type, 'img')
  assert.equal(explicit.toybox_cover_source, 'explicit')
  assert.equal(disabled.cover, false)
  assert.equal(disabled.toybox_cover_source, 'disabled')
})

test('recognizes avif, bmp and ico covers, with a query or fragment, but not CSS backgrounds', () => {
  const applyCover = loadFilter(['/img/fallback.jpg'])
  for (const cover of ['/img/cover.avif', '/img/cover.AVIF?v=2', '/img/cover.webp#crop', '/img/cover.bmp', '/favicon.ico']) {
    const post = applyCover({ path: 'image/', cover })
    assert.equal(post.cover, cover)
    assert.equal(post.cover_type, 'img', cover)
  }
  for (const cover of ['#f8f6f1', 'linear-gradient(#fff, #000)', '/img/cover.avif.txt']) {
    assert.equal(applyCover({ path: 'background/', cover }).cover_type, undefined, cover)
  }

  const { isImgOrUrl } = loadHexo('scripts/helpers/page.js').helpers
  assert.equal(isImgOrUrl('/img/top.avif'), true)
  assert.equal(isImgOrUrl('#202633'), false)
})

test('post asset folders resolve bare cover names next to the permalink, without .html', () => {
  const applyCover = loadFilter(['/img/fallback.jpg'], true)
  const cover = data => { const post = applyCover(Object.assign({ cover: 'cover.avif', top_img: 'top.png' }, data)); return [post.cover, post.top_img] }

  assert.deepEqual(cover({ path: '2026/01/02/foo.html', source: '_posts/foo.md' }), ['2026/01/02/foo/cover.avif', '2026/01/02/foo/top.png'])
  assert.deepEqual(cover({ path: '2026/01/02/foo/', source: '_posts/2026/foo.md' }), ['2026/01/02/foo/cover.avif', '2026/01/02/foo/top.png'])
  assert.deepEqual(cover({ path: 'drafts/bar.htm', source: '_drafts/bar.md' }), ['drafts/bar/cover.avif', 'drafts/bar/top.png'])
  // Pages keep their files beside index.html.
  assert.deepEqual(cover({ path: 'about/index.html', source: 'about/index.md' }), ['about/cover.avif', 'about/top.png'])
  assert.deepEqual(cover({ path: 'colophon.html', source: 'colophon.md' }), ['cover.avif', 'top.png'])
  // Paths and URLs are used as written.
  assert.deepEqual(cover({ path: 'foo.html', source: '_posts/foo.md', cover: '/img/a.jpg', top_img: 'https://cdn.example.com/b.png' }), ['/img/a.jpg', 'https://cdn.example.com/b.png'])

  const incremental = applyCover(applyCover({ path: 'foo.html', source: '_posts/foo.md', cover: 'cover.jpg' }))
  assert.equal(incremental.cover, 'foo/cover.jpg')
})

test('renders bundled fallback images with an otherwise default configuration', () => {
  const applyCover = loadFilter([], false, [{ src: '/img/home-toybox/card-aqua-scene.jpg' }])
  const article = applyCover({ path: 'hello-world/' })
  assert.equal(article.cover, '/img/home-toybox/card-aqua-scene.jpg')
  assert.equal(article.cover_type, 'img')
  assert.equal(article.toybox_cover_source, 'fallback')
})

test('an empty default_cover falls back to the bundled covers everywhere', () => {
  const { fallbackCovers } = require('../lib/covers')
  const theme = { cover: { default_cover: '' }, toybox: { home: { fallback_covers: [{ src: '/a.webp', fallback: '/a.png' }, '/b.jpg', {}] } } }
  assert.deepEqual(fallbackCovers(theme), ['/a.webp', '/b.jpg'])
  assert.deepEqual(fallbackCovers({ cover: { default_cover: '/only.jpg' } }), ['/only.jpg'])
  const applyCover = loadFilter('', false, theme.toybox.home.fallback_covers)
  assert.equal(['/a.webp', '/b.jpg'].includes(applyCover({ path: 'empty-default/' }).cover), true)

  const helper = loadHexo('scripts/helpers/cartridge-cover.js').helpers.toybox_cover
  const posts = [{ path: 'x/', toybox_cover_source: 'fallback', cover: '/b.jpg' }, { path: 'y/', toybox_cover_source: 'fallback', cover: '/a.webp' }]
  const context = { theme, site: { posts: { sort: () => posts } } }
  assert.deepEqual(posts.map(post => helper.call(context, post)), ['/a.webp', '/b.jpg'])
})

test('social previews and the share widget use the sleeve artwork', () => {
  const locals = {
    page: { cover: '/img/provisional.jpg', cover_type: 'img' },
    theme: { avatar: { img: '/img/avatar.png' }, sharejs: { sites: 'twitter' }, asset: { sharejs_css: '/share.css', sharejs: '/share.js' } },
    toybox_cover: () => '/img/sleeve.jpg',
    is_post: () => true,
    full_url_for: value => 'https://example.com' + value,
    url_for: value => value,
    toybox_asset: value => value,
    config: { pretty_urls: { trailing_index: true, trailing_html: true } },
    urlNoIndex: () => 'https://example.com/post/',
    toybox_meta_description: () => 'Summary',
    open_graph: options => `<meta property="og:image" content="${options.image}">`
  }
  const og = compile('layout/includes/head/Open_Graph.pug')(locals)
  const share = compile('layout/includes/third-party/share/share-js.pug')(locals)
  assert.match(og, /content="https:\/\/example\.com\/img\/sleeve\.jpg"/)
  // Weibo and QQ need an absolute share image URL.
  assert.match(share, /data-image="https:\/\/example\.com\/img\/sleeve\.jpg"/)
  locals.page = { cover: false }
  assert.match(compile('layout/includes/head/Open_Graph.pug')(locals), /\/img\/avatar\.png/)
})
