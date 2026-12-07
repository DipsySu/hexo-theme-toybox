'use strict'

// Plain-text summaries of rendered posts, for meta descriptions and the
// collection ledger.

const { stripHTML } = require('hexo-util')

// Not prose: highlight.js figures (with their line-number gutter), Prism and
// plain <pre> blocks, script and style bodies. strip_html keeps their text,
// which turned code-heavy summaries into "123456789NSMutableArray".
const CODE = /<figure\b[^>]*\bclass\s*=\s*["'][^"']*\bhighlight\b[^>]*>[\s\S]*?<\/figure\s*>|<(pre|script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi
// Block boundaries become spaces so paragraphs and headings do not run together.
const BLOCK = /<\/?(?:address|article|aside|blockquote|br|dd|details|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|li|main|nav|ol|p|section|summary|table|tbody|td|tfoot|th|thead|tr|ul)\b[^>]*>/gi
const ENTITY = /&(?:#(\d{1,7})|#[xX]([\da-fA-F]{1,6})|([A-Za-z][A-Za-z\d]{1,31}));/g
const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ',
  hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  laquo: '«', raquo: '»', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™', times: '×', divide: '÷'
}

function decodeEntities (text) {
  return text.replace(ENTITY, (entity, decimal, hex, name) => {
    if (name) return Object.prototype.hasOwnProperty.call(NAMED, name) ? NAMED[name] : entity
    const code = decimal ? parseInt(decimal, 10) : parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : entity
  })
}

// Rendered HTML to one line of decoded text (entities resolved, so it is not HTML).
function plainText (html) {
  if (typeof html !== 'string' || !html) return ''
  return decodeEntities(stripHTML(html.replace(CODE, ' ').replace(BLOCK, ' '))).replace(/\s+/g, ' ').trim()
}

// At most `limit` characters, counted in code points so emoji stay whole. A cut
// text ends with an ellipsis and backs off to a space instead of splitting a
// Latin word.
function clip (text, limit) {
  const chars = Array.from(text)
  if (chars.length <= limit) return text
  let cut = chars.slice(0, Math.max(0, limit - 1)).join('')
  if (/\w$/.test(cut) && /^\w/.test(chars[limit - 1])) {
    const space = cut.lastIndexOf(' ')
    if (space > 0 && cut.length - space < 24) cut = cut.slice(0, space)
  }
  return cut.trimEnd() + '…'
}

// Hexo open_graph's order: the author's description, the <!-- more --> excerpt,
// then the whole post.
function summaryText (post) {
  if (!post) return ''
  return plainText(post.description) || plainText(post.excerpt) || plainText(post.content)
}

// For templates that escape their output (Pug `=`).
function excerptText (post, length = 160) {
  return clip(summaryText(post), length)
}

const escapeMeta = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const oneLine = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''

// For open_graph's description option, which strips tags again (a bare "<"
// would start one) and cuts at 200 UTF-16 units before escaping. The text comes
// escaped and already within 200 units, so that cut never splits an entity. A
// post with no prose falls back to its title, a page with no body (home,
// archives) to the site description; both are plain text, not HTML.
function metaDescription (post, config, length = 160) {
  const hasBody = Boolean(post && (post.excerpt || post.content))
  const text = summaryText(post) || (hasBody && oneLine(post.title)) || oneLine(config && config.description)
  let limit = length
  let out = escapeMeta(clip(text, limit))
  while (out.length > 200 && limit > 1) {
    limit = Math.max(1, Math.floor(limit * 200 / out.length))
    out = escapeMeta(clip(text, limit))
  }
  return out
}

module.exports = { plainText, clip, excerptText, metaDescription }
