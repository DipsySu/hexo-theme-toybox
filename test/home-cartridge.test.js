'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const pug = require('pug')
const { file, read } = require('./helpers')
const mixin = 'layout/includes/mixins/post-ui.pug'
const render = pug.compile(read(mixin) + '\n+postUI(page.posts.data)\n', { filename: file(mixin) })

// The home shelf (or another post list) for the given posts.
function shelf(posts, { homeImage, home = true, covers = true, excerpt = { method: false }, dateType = false, url_for = value => value } = {}) {
  return render({
    page: { posts: { data: posts.map(post => Object.assign({ categories: { data: [] }, tags: { data: [] } }, post)) } },
    theme: { cover: { index_enable: covers, position: 'left' }, error_img: { post_page: '/fallback.png' }, post_meta: { page: { date_type: dateType } }, index_post_content: excerpt },
    toybox_cover: article => article.cover,
    toybox_home_image: homeImage,
    strip_html: html => html.replace(/<[^>]+>/g, ''),
    is_home: () => home,
    url_for,
    config: { date_format: 'YYYY-MM-DD' },
    date: value => value.toISOString().slice(0, 10),
    date_xml: value => value.toISOString(),
    full_date: value => value.toISOString(),
    toybox_text: key => key,
    _p: key => key
  })
}

const cartridges = options => shelf([
  { title: 'A < B & C', path: 'first/', cover: '/cover.png', cover_type: 'img' },
  { title: 'Second', path: 'second/', cover: false }
], Object.assign({ url_for: value => '/project/' + value.replace(/^\//, '') }, options))
const numbered = (count, options) => shelf(Array.from({ length: count }, (_, index) => ({ title: 'Post ' + index, path: `p${index}/`, cover: `/c${index}.png`, cover_type: 'img', content: '<p>x</p>' })), options)

test('the inline desktop hand bootstrap selects the middle before external scripts arrive', () => {
  const home = read('layout/index.pug')
  const track = home.indexOf(".toybox-card-track(role='list')")
  const bootstrap = home.indexOf('Run while the parser still holds this row')
  assert.ok(track >= 0 && bootstrap > track, 'the bootstrap follows the rendered cartridges')
  assert.match(home, /document\.body\.classList\.contains\('toybox-paper'\)/)
  assert.match(home, /window\.matchMedia\('\(min-width: 1024px\) and \(hover: hover\) and \(pointer: fine\)'\)\.matches/)
  assert.match(home, /var count = Math\.min\(cards\.length, 5\)/)
  assert.match(home, /var selected = Math\.floor\(\(count - 1\) \/ 2\)/)
  assert.match(home, /card\.classList\.toggle\('toybox-featured', index === selected\)/)
  assert.match(home, /slot\.setAttribute\('aria-pressed', current \? 'true' : 'false'\)/)
  assert.doesNotMatch(read('source/js/pixel-anim-toggle.js'), /cards\.forEach\(function\(card, index\) \{\s*setCartridgeCardMode\(card, index === 0, cards\.length\)/)
})

test('cartridge decoration is present in SSR and does not replace article links', () => {
  const html = cartridges()
  assert.equal((html.match(/class="toybox-selection-frame" aria-hidden="true"/g) || []).length, 2)
  assert.match(html, /data-toybox-slot="0" data-toybox-number="1"/)
  assert.match(html, /data-toybox-slot="1" data-toybox-number="2"/)
  assert.match(html, /class="toybox-open-button" href="\/project\/first\/" aria-label="A &lt; B &amp; C"/)
  assert.match(html, /data-toybox-i18n="home.read"/)
  assert.match(html, /aria-hidden="true">A<\/span>/)
  assert.equal((html.match(/class="toybox-card-foil" aria-hidden="true"/g) || []).length, 1)
  assert.equal((html.match(/class="toybox-card-glare" aria-hidden="true"/g) || []).length, 2)
})

test('desktop hand dates provide a visual idle anchor without a second timestamp', () => {
  const created = new Date('2023-09-16T00:00:00Z')
  const updated = new Date('2023-09-17T00:00:00Z')
  const html = shelf([{ title: 'T', path: 't/', cover: false, date: created, updated }], { dateType: 'both' })
  assert.match(html, /class="toybox-hand-date" aria-hidden="true">2023-09-16<span class="toybox-hand-date-separator">\|<\/span>2023-09-17<\/span>/)
  assert.equal((html.match(/<time /g) || []).length, 2)
  const noDate = shelf([{ title: 'T', path: 't/', cover: false, date: created }])
  assert.doesNotMatch(noDate, /toybox-hand-date/)
})

test('the initial rendered hand ranks all cartridges around the first card and keeps the article links', () => {
  for (const n of [1, 2, 7]) {
    const html = numbered(n)
    const cards = [...html.matchAll(/<div class="recent-post-item[^"]*"[^>]*>/g)]
    assert.equal(cards.length, n)
    for (const [index, [tag]] of cards.entries()) {
      const style = tag.match(/style="([^"]+)"/)[1]
      const variables = Object.fromEntries([...style.matchAll(/(--hand-[a-z]+):\s*(\d+)/g)].map(match => [match[1], Number(match[2])]))
      assert.deepEqual(variables, { '--hand-side': index ? 1 : 0, '--hand-depth': Math.min(index, 3), '--hand-layer': n - index })
      assert.ok(html.includes(`class="article-title" href="p${index}/"`))
    }
  }
})

test('cartridges retain usable text and links when all covers are disabled', () => {
  const html = cartridges({ covers: false })
  assert.doesNotMatch(html, /class="post_cover/)
  assert.equal((html.match(/recent-post-info no-cover/g) || []).length, 2)
  assert.match(html, /href="\/project\/first\/"/)
  assert.match(html, /href="\/project\/second\/"/)
  assert.equal((html.match(/toybox-open-button/g) || []).length, 2)
})

test('home selection decorations do not leak into other post lists', () => {
  const html = cartridges({ home: false })
  assert.doesNotMatch(html, /toybox-selection-frame|toybox-open-button|toybox-card-foil|toybox-card-glare/)
  assert.match(html, /class="article-title"/)
})

test('the first two home covers load with the page and only the first is high priority', () => {
  const covers = numbered(6).match(/<img class="post-bg"[^>]*>/g)
  assert.equal(covers.length, 6)
  assert.match(covers[0], /loading="eager" fetchpriority="high"/)
  assert.doesNotMatch(covers[0], /decoding=/)
  assert.match(covers[1], /loading="eager" decoding="async"/)
  covers.slice(1).forEach(cover => assert.doesNotMatch(cover, /fetchpriority/))
  // Off-screen on phones; a desktop still fetches the visible ones at once.
  covers.slice(2).forEach(cover => assert.match(cover, /loading="lazy" decoding="async"/))
  numbered(2, { home: false }).match(/<img class="post-bg"[^>]*>/g).forEach(cover => {
    assert.match(cover, /loading="lazy" decoding="async"/)
    assert.doesNotMatch(cover, /fetchpriority/)
  })
})

test('excerpts never end inside an HTML entity', () => {
  const excerptOf = (content, length) => shelf([{ title: 'T', path: 't/', cover: false, content }], { home: false, excerpt: { method: 3, length } })
    .match(/<div class="content">([^<]*)<\/div>/)[1]
  assert.equal(excerptOf('ab &#123; cd', 5), 'ab &#123; ...')
  assert.equal(excerptOf('ab &quot;c&quot;', 3), 'ab  ...')
  assert.equal(excerptOf('ab &amp;', 4), 'ab &amp;')
  assert.equal(excerptOf('plain text here', 5), 'plain ...')
})

test('only later home cards can serve inline phone previews, keeping a real image without scripts', () => {
  const homeImage = url => ({ preview: 'data:image/webp;base64,AAAA', srcset: url + ' 1x, /big.png 2x' })
  const html = numbered(5, { homeImage })
  assert.equal((html.match(/<picture class="toybox-lazy-cover">/g) || []).length, 3)
  assert.equal((html.match(/media="\(max-width: 680px\) and \(scripting: enabled\)"/g) || []).length, 3)
  assert.equal((html.match(/type="image\/webp" srcset="data:image\/webp;base64,AAAA"/g) || []).length, 3)
  const images = html.match(/<img class="post-bg"[^>]*>/g)
  assert.equal(images.length, 5)
  images.forEach((tag, index) => assert.ok(tag.includes('src="/c' + index + '.png" srcset="/c' + index + '.png 1x, /big.png 2x"')))
  assert.doesNotMatch(numbered(5, { homeImage, home: false }), /<picture|srcset="/)
  assert.doesNotMatch(numbered(5), /<picture|srcset="/)
})
