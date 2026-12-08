'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const yaml = require('js-yaml')
const { compile, file, loadHexo, read } = require('./helpers')
const { sizeKey } = require('../lib/image-size')

// A site's source/_data/image_sizes.yml. Example hosts only: the theme ships no list.
const LIST = {
  'https://img.example.com/shots/a.png': [1202, 526],
  'http://img.example.com/blog/legacy.jpg': [826, 279],
  'https://img.example.com/2018-09-18%2020.06.41.gif': [1007, 644],
  'https://cdn.example.net/photo.jpg?x=1&y=2': [640, 480],
  '/img/posts/chart.png?label=a%20b': [10, 5],
  '/img/posts/local.png': [300, 200]
}

// The real helper, with `data` standing in for Hexo's Data model (one entry per
// source/_data file). Like the model, it is read on every call.
function createHelper ({ data = { image_sizes: LIST }, config = { enable: true, data: 'image_sizes' } } = {}) {
  const warnings = []
  const lookups = []
  const { helpers, filters } = loadHexo('scripts/helpers/image-size.js', {
    theme: { config: { image_size: config } },
    log: { warn: message => warnings.push(message) },
    model: name => {
      assert.equal(name, 'Data')
      return { findById: id => { lookups.push(id); return data[id] === undefined ? undefined : { _id: id, data: data[id] } } }
    }
  })
  return { render: helpers.toybox_image_sizes, filters, warnings, lookups }
}

const A = 'https://img.example.com/shots/a.png'
const size = (width, height) => ` width="${width}" height="${height}" data-image-size`
const SIZE_A = size(1202, 526)

test('the article template sizes listed images as it renders, leaving the post content Hexo caches alone', () => {
  const { render, filters } = createHelper()
  assert.deepEqual(filters, {})
  const page = { content: `<p><img src="${A}" alt="A"></p>` }
  const html = compile('layout/includes/post/reader.pug')({ showToc: false, theme: {}, page, toybox_image_sizes: render })
  assert.ok(html.endsWith(`<article class="post-content" id="article-container"><p><img${SIZE_A} src="${A}" alt="A"></p></article></div>`), html)
  assert.equal(page.content, `<p><img src="${A}" alt="A"></p>`)
})

test('a changed or removed list entry shows on the next render, without hexo clean', () => {
  const data = { image_sizes: { '/img/a.png': [100, 200] } }
  const { render } = createHelper({ data })
  // The post's rendered content, which Hexo keeps unchanged between runs.
  const content = '<img src="/img/a.png">'
  assert.equal(render(content), `<img${size(100, 200)} src="/img/a.png">`)
  // Hexo's data processor replaces the entry when image_sizes.yml changes…
  data.image_sizes = { '/img/a.png': [300, 400] }
  assert.equal(render(content), `<img${size(300, 400)} src="/img/a.png">`)
  data.image_sizes = { '/img/other.png': [300, 400] }
  assert.equal(render(content), content)
  // …and drops it when the file is deleted.
  delete data.image_sizes
  assert.equal(render(content), content)
})

test('sizes and native lazy loading combine with either lazyload field', () => {
  const { render } = createHelper()
  const lazyload = field => loadHexo('scripts/filters/post_lazyload.js', { theme: { config: { lazyload: { enable: true, field } } } }).filters
  // field: post marks the post content before the article renders.
  const post = { content: `<img src="${A}">` }
  lazyload('post').after_post_render(post)
  assert.equal(render(post.content), `<img${SIZE_A} loading="lazy" decoding="async" src="${A}">`)
  // field: site marks the finished page.
  assert.equal(lazyload('site')['after_render:html'](render(`<img src="${A}">`)), `<img loading="lazy" decoding="async"${SIZE_A} src="${A}">`)
})

test('unlisted and unavailable images keep their markup and are never guessed', () => {
  const { render, warnings } = createHelper()
  const html = [
    '<img src="https://img.example.com/shots/missing.png">',
    // A historical upload that could not be measured is simply not in the list.
    '<img src="https://old.example.org/wp-content/uploads/2018/11/gone.jpg" alt="-w601">',
    '<img src="/img/posts/other.png">'
  ].join('')
  assert.equal(render(html), html)
  assert.deepEqual(warnings, [])
})

test('explicit sizes, data-no-size, images without a real src and <picture> art direction are left alone', () => {
  const { render } = createHelper()
  const html = [
    `<img src="${A}" width="600">`,
    `<img height=100 src="${A}">`,
    `<img WIDTH="50%" src="${A}">`,
    `<img src="${A}" width="70" height="40" data-no-size>`,
    `<img src="${A}" data-no-size>`,
    `<img data-src="${A}">`,
    `<img src="" data-src="${A}">`,
    '<img src="   ">',
    `<picture><source media="(max-width: 600px)" srcset="/img/posts/local.png"><img src="${A}"></picture>`
  ].join('')
  assert.equal(render(html), html)
  assert.equal(render(`</picture><img src="${A}">`), `</picture><img${SIZE_A} src="${A}">`)
})

test('only real <img> start tags change; comments, text-only elements and attribute values keep every byte', () => {
  const { render } = createHelper()
  const inert = [
    `<!-- <img src="${A}"> -->`,
    `<script>document.write('<img src="${A}">')</script>`,
    `<SCRIPT type="text/template">'</scripty><img src="${A}">'</SCRIPT >`,
    `<style>/* <img src="${A}"> */</style>`,
    `<textarea><img src="${A}"></textarea>`,
    `<noscript><img src="${A}"></noscript>`,
    `<div data-html='<img src="${A}">' title="<img src=${A}>"></div>`,
    `<pre><code>&lt;img src="${A}"&gt;</code></pre>`,
    `<![CDATA[<img src="${A}">]]>`,
    `<?php echo '<img src="${A}">' ?>`,
    `<picture><source srcset="${A}"></picture>`,
    `<video src="${A}"></video>`,
    `<img-compare src="${A}"></img-compare>`,
    `<svg><image href="${A}"/></svg>`,
    `<a href="${A}">a.png</a>`
  ].join('\n')
  assert.equal(render(inert), inert)
  // Around a real image nothing else moves, its own spacing, case and quoting included.
  assert.equal(render(`${inert}\n<IMG\n  SRC='${A}'  alt=x />\n${inert}`), `${inert}\n<IMG${SIZE_A}\n  SRC='${A}'  alt=x />\n${inert}`)
  // <!--> closes at once, so the image after it is real.
  assert.equal(render(`<!--><img src="${A}">`), `<!--><img${SIZE_A} src="${A}">`)
  // Markup the document ends inside of is not a tag.
  for (const open of [`<img src="${A}"`, `<img alt="> <img src=${A}>`, `<!-- <img src="${A}">`, `<script><img src="${A}">`]) {
    assert.equal(render(open), open)
  }
})

test('quoted ">", attribute-like text in values and every quoting style are read correctly', () => {
  const { render } = createHelper()
  assert.equal(
    render(`<img alt="a > b src=${A} width=1" title='x>y'\n src="/img/posts/local.png">`),
    `<img${size(300, 200)} alt="a > b src=${A} width=1" title='x>y'\n src="/img/posts/local.png">`
  )
  assert.equal(render('<IMG SRC=/img/posts/local.png>'), `<IMG${size(300, 200)} SRC=/img/posts/local.png>`)
  assert.equal(render('<img src=\'/img/posts/local.png\'/>'), `<img${size(300, 200)} src='/img/posts/local.png'/>`)
  // As in a browser, the first src counts.
  const twice = '<img src="/img/posts/unlisted.png" src="/img/posts/local.png">'
  assert.equal(render(twice), twice)
})

test('query strings match exactly as written, so a variant or a differently escaped query never gets the size', () => {
  const { render } = createHelper()
  for (const src of [`${A}?imageView2/1/w/200/h/200`, `${A}?w=200`, 'https://cdn.example.net/photo.jpg', 'https://cdn.example.net/photo.jpg?y=2&amp;x=1', '/img/posts/chart.png', '/img/posts/chart.png?label=a b', '/img/posts/chart.png?label=a%2520b']) {
    assert.equal(render(`<img src="${src}">`), `<img src="${src}">`, src)
  }
  // The rendered src escapes & as &amp;; the list holds the plain URL.
  assert.equal(render('<img src="https://cdn.example.net/photo.jpg?x=1&amp;y=2">'), `<img${size(640, 480)} src="https://cdn.example.net/photo.jpg?x=1&amp;y=2">`)
  assert.equal(render('<img src="/img/posts/chart.png?label=a%20b">'), `<img${size(10, 5)} src="/img/posts/chart.png?label=a%20b">`)
})

test('http, https and protocol-relative forms of a listed URL share its size; paths stay exact', () => {
  const { render } = createHelper()
  for (const src of ['http://img.example.com/blog/legacy.jpg', 'https://img.example.com/blog/legacy.jpg', '//IMG.Example.com/blog/legacy.jpg', 'HTTPS://img.example.com/blog/legacy.jpg']) {
    assert.equal(render(`<img src="${src}">`), `<img${size(826, 279)} src="${src}">`, src)
  }
  for (const src of ['https://img.example.com/blog/Legacy.jpg', '//img.example.com/img/posts/local.png', 'img/posts/local.png', 'ftp://img.example.com/blog/legacy.jpg']) {
    assert.equal(render(`<img src="${src}">`), `<img src="${src}">`, src)
  }
  const gif = 'https://img.example.com/2018-09-18%2020.06.41.gif'
  assert.equal(render(`<img src="${gif}">`), `<img${size(1007, 644)} src="${gif}">`)
  assert.equal(sizeKey('https://img.example.com/a b.gif'), sizeKey('https://img.example.com/a%20b.gif'))
  // Escaped reserved characters are a different path, and never a query.
  assert.notEqual(sizeKey('/a%2Fb.png'), sizeKey('/a/b.png'))
  assert.notEqual(sizeKey('/a%3Fb.png'), sizeKey('/a?b.png'))
})

test('conflicting and malformed list entries size nothing and are reported once', () => {
  const { render, warnings } = createHelper({
    data: {
      image_sizes: {
        'http://img.example.com/a.png': [100, 50],
        'https://img.example.com/a.png': [200, 100],
        '//img.example.com/a.png': [100, 50],
        'https://img.example.com/same.png': [10, 10],
        'http://img.example.com/same.png': [10, 10],
        '/zero.png': [0, 10],
        '/float.png': [10.5, 10],
        '/text.png': '640x480',
        '/three.png': [1, 2, 3],
        '/ok.png': [4, 3]
      }
    }
  })
  const html = '<img src="https://img.example.com/a.png"><img src="/zero.png"><img src="/float.png"><img src="/text.png"><img src="/three.png">'
  assert.equal(render(html), html)
  assert.equal(render('<img src="//img.example.com/same.png"><img src="/ok.png">'), `<img${size(10, 10)} src="//img.example.com/same.png"><img${size(4, 3)} src="/ok.png">`)
  assert.equal(warnings.length, 5, warnings.join('\n'))
  assert.ok(warnings.every(message => message.startsWith('image_size: ')))
  assert.match(warnings[0], /https:\/\/img\.example\.com\/a\.png: .*neither is used/)
})

test('switched off, unconfigured or without a list, the helper changes nothing', () => {
  const html = `<img src="${A}">`
  const off = createHelper({ config: { enable: false, data: 'image_sizes' } })
  assert.equal(off.render(html), html)
  assert.deepEqual(off.lookups, [])
  assert.equal(createHelper({ config: null }).render(html), html)
  const missing = createHelper({ data: {} })
  assert.equal(missing.render(html), html)
  assert.deepEqual(missing.warnings, [])
  const list = createHelper({ data: { image_sizes: [[A, 1, 1]] } })
  assert.equal(list.render(html), html)
  assert.equal(list.warnings.length, 1)
  // data names another source/_data file.
  const named = createHelper({ data: { photo_sizes: { [A]: [3, 2] } }, config: { enable: true, data: 'photo_sizes' } })
  assert.equal(named.render(html), `<img${size(3, 2)} src="${A}">`)
  assert.deepEqual(named.lookups, ['photo_sizes'])
})

test('theme defaults turn sizing on and ship no list; only sized images get auto height', () => {
  assert.deepEqual(yaml.load(read('_config.yml')).image_size, { enable: true, data: 'image_sizes' })
  assert.equal(fs.existsSync(file('source/_data')), false)
  // max-width narrows a wide image on phones; auto height keeps the listed ratio.
  // An author's own width and height (data-no-size included) stay exact.
  const styles = read('source/css/_layout/post.styl')
  assert.match(styles, /^#article-container\n[\s\S]*?\n {2}img\n {4}display: block\n {4}margin: 0 auto 20px\n {4}max-width: 100%\n {4}transition: [^\n]+\n\n {4}\/\/ [^\n]+\n {4}&\[data-image-size\]\n {6}height: auto\n/m)
  assert.equal(styles.match(/height: auto/g).length, 1)
})
