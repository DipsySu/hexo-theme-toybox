'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { loadHexo } = require('./helpers')
const { plainText, clip, excerptText, metaDescription } = require('../lib/excerpt')

// What Hexo renders for a fenced code block with highlight.js line numbers.
const highlighted = '<figure class="highlight objc"><table><tr><td class="gutter"><pre>' +
  '<span class="line">1</span><br><span class="line">2</span><br><span class="line">3</span><br></pre></td>' +
  '<td class="code"><pre><span class="line"><span class="built_in">NSMutableArray</span> *list = [<span class="built_in">NSMutableArray</span> array];</span><br>' +
  '<span class="line">[list addObject:@1];</span><br><span class="line"><span class="keyword">return</span> list;</span><br></pre></td></tr></table></figure>'
const prism = '<pre class="line-numbers language-js" data-language="js"><code class="language-js">const answer = 42' +
  '<span aria-hidden="true" class="line-numbers-rows"><span></span><span></span></span></code></pre>'

const codePost = {
  title: 'LeetCode Day 1',
  content: '<p>用哈希表记录每个字符最后出现的位置。</p>\n' + highlighted + '\n<h2 id="complexity">复杂度</h2><p>时间复杂度 O(n)。</p>' +
    prism + '<script>window.MathJax = { tex: {} }</script><style>.post { color: red }</style>'
}

test('summaries leave out code blocks, their line-number gutters, scripts and styles', () => {
  const text = excerptText(codePost)
  assert.equal(text, '用哈希表记录每个字符最后出现的位置。 复杂度 时间复杂度 O(n)。')
  assert.doesNotMatch(text, /123|NSMutableArray|answer|MathJax|color/)
  assert.doesNotMatch(metaDescription(codePost), /\d{3}|NSMutableArray/)
})

test('summaries keep block boundaries as spaces and decode entities to plain text', () => {
  assert.equal(plainText('<h2>Title</h2><p>First line<br>second</p><ul><li>one</li><li>two</li></ul>'), 'Title First line second one two')
  assert.equal(plainText('<p>a &lt; b &amp;&amp; it&#39;s &#x4e2d;&#25991; &nbsp;&hellip;</p>'), 'a < b && it\'s 中文 …')
  // An escaped entity stays text, unknown names and invalid code points stay as written.
  assert.equal(plainText('<p>write &amp;lt; for &lt;, &unknown; &#xD800; &#0;</p>'), 'write &lt; for <, &unknown; &#xD800; &#0;')
  assert.equal(plainText(''), '')
  assert.equal(plainText(undefined), '')
  assert.equal(plainText({ length: 3 }), '')
})

test('summaries prefer the author description, then the more excerpt, then the post', () => {
  const content = '<p>Body text.</p>'
  assert.equal(excerptText({ description: 'Written <em>by hand</em>.', excerpt: '<p>Excerpt.</p>', content }), 'Written by hand.')
  assert.equal(excerptText({ description: '', excerpt: '<p>Excerpt.</p>', content }), 'Excerpt.')
  assert.equal(excerptText({ excerpt: highlighted, content }), 'Body text.')
  assert.equal(excerptText({ content }), 'Body text.')
  assert.equal(excerptText(null), '')
})

test('summaries are clipped by characters with an ellipsis, never inside an emoji or a short word', () => {
  assert.equal(clip('abcdef', 6), 'abcdef')
  assert.equal(clip('abcdef', 4), 'abc…')
  assert.equal(clip('hello wonderful world', 10), 'hello…')
  assert.equal(clip('一二三四五六', 4), '一二三…')
  assert.equal(clip('😀😀😀😀', 3), '😀😀…')
  assert.equal(clip('ab  cd', 4), 'ab…')

  const long = '<p>' + '字'.repeat(400) + '</p>'
  assert.equal(Array.from(excerptText({ content: long })).length, 160)
  assert.equal(Array.from(excerptText({ content: long }, 20)).length, 20)
  assert.equal(excerptText({ content: long }, 20), '字'.repeat(19) + '…')
})

test('meta descriptions are escaped for open_graph and fit its 200-character cut', () => {
  assert.equal(metaDescription({ content: '<p>a &lt;b&gt; &amp; c</p>' }), 'a &lt;b&gt; &amp; c')

  const ampersands = metaDescription({ content: '<p>' + '&amp;'.repeat(300) + '</p>' })
  assert.ok(ampersands.length <= 200, ampersands.length)
  assert.match(ampersands, /^(?:&amp;)+…$/)

  const prose = metaDescription({ content: '<p>' + 'word '.repeat(100) + '</p>' })
  assert.ok(prose.length <= 160 && prose.endsWith('word…'), prose)
})

test('meta descriptions fall back to the title, then the site description', () => {
  const config = { description: '  A  small\nblog  ' }
  assert.equal(metaDescription({ title: 'Code only', content: highlighted }, config), 'Code only')
  assert.equal(metaDescription({ title: 'R&D <notes>', content: '<p><img src="/a.png"></p>' }, config), 'R&amp;D &lt;notes&gt;')
  // Home, archives and tag pages have no body of their own.
  assert.equal(metaDescription({ title: 'Archives' }, config), 'A small blog')
  assert.equal(metaDescription({}, {}), '')
  assert.equal(metaDescription(undefined, undefined), '')
})

test('the helpers read the page and site config from the template context', () => {
  const { helpers } = loadHexo('scripts/helpers/excerpt.js')
  const context = { page: codePost, config: { description: 'Site' } }
  assert.equal(helpers.toybox_meta_description.call(context, codePost), metaDescription(codePost))
  assert.equal(helpers.toybox_meta_description.call({ page: {}, config: { description: 'Site' } }), 'Site')
  assert.equal(helpers.toybox_excerpt_text.call(context, codePost, 12), clip(excerptText(codePost), 12))
})

function hexoOpenGraph () {
  for (const id of ['hexo/dist/plugins/helper/open_graph', 'hexo/lib/plugins/helper/open_graph']) {
    try { return require(id) } catch (error) {}
  }
}

const openGraph = hexoOpenGraph()

test('Hexo open_graph prints the description once escaped and uncut', { skip: !openGraph && 'hexo is not installed' }, () => {
  const render = (page, description) => openGraph.call({
    page,
    config: { title: 'Toybox', url: 'https://example.com', pretty_urls: { trailing_index: true, trailing_html: true } },
    url: 'https://example.com/post/',
    is_post: () => true
  }, { description })
  const content = (html, name) => html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))[1]
  const decode = text => text.replace(/&#x2F;/g, '/').replace(/&#x3D;/g, '=').replace(/&#39;/g, '\'').replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

  const html = render(codePost, metaDescription(codePost))
  assert.equal(decode(content(html, 'description')), '用哈希表记录每个字符最后出现的位置。 复杂度 时间复杂度 O(n)。')
  assert.equal(content(html, 'og:description'), content(html, 'description'))

  const tricky = { content: '<p>Use &amp;lt; for &lt; in a/b=c &amp; "quotes"</p>' }
  assert.equal(decode(content(render(tricky, metaDescription(tricky)), 'description')), 'Use &lt; for < in a/b=c & "quotes"')

  const long = { content: '<p>' + '&amp;&lt;'.repeat(150) + '</p>' }
  const printed = decode(content(render(long, metaDescription(long)), 'description'))
  assert.match(printed, /^(?:&<)+&?…$/)
})
