'use strict'

// Width and height attributes for article images whose intrinsic size the site
// lists in a data file, so the browser reserves their box before they load.
// Nothing here reads image files or the network: an image the list does not
// name is left exactly as it was.

// Marks the images given a size here. Only they get height: auto in the
// article styles, so an author's own width and height keep their meaning.
const MARKER = 'data-image-size'

// The character references a URL in an attribute can carry (&amp; above all).
const ENTITY = /&(?:#(\d{1,7})|#[xX]([\da-fA-F]{1,6})|(amp|quot|apos|lt|gt));/g
const NAMED = { amp: '&', quot: '"', apos: '\'', lt: '<', gt: '>' }

function decodeEntities (text) {
  return text.replace(ENTITY, (entity, decimal, hex, name) => {
    if (name) return NAMED[name]
    const code = decimal ? parseInt(decimal, 10) : parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : entity
  })
}

// The form a list entry and a src are compared in. http, https and
// protocol-relative URLs of one host and path are the same picture, and the
// host is case-insensitive; in the path, escapes that decodeURI resolves (%20)
// match the character. The query and fragment stay exactly as written, so a
// resized or cropped variant (?imageView2/1/w/200) never borrows the
// original's size and an escaped query value is never read as another.
function sizeKey (url) {
  const text = String(url).trim()
  const cut = text.search(/[?#]/)
  let path = cut < 0 ? text : text.slice(0, cut)
  try { path = decodeURI(path) } catch (error) {}
  const remote = path.match(/^(?:https?:)?\/\/([^/]*)([\s\S]*)$/i)
  return (remote ? '//' + remote[1].toLowerCase() + remote[2] : path) + (cut < 0 ? '' : text.slice(cut))
}

const isSize = value => Array.isArray(value) && value.length === 2 && value.every(n => Number.isSafeInteger(n) && n > 0)

// The site's list ({ url: [width, height] }) as a Map keyed by sizeKey. A
// malformed entry, or two entries that name one picture with different sizes,
// size nothing and are reported through `warn` instead.
function sizeTable (list, warn = () => {}) {
  const table = new Map()
  if (list == null) return table
  if (typeof list !== 'object' || Array.isArray(list)) {
    warn('the image size list must map each URL to [width, height]')
    return table
  }
  const conflicts = new Set()
  for (const [url, size] of Object.entries(list)) {
    const key = sizeKey(url)
    if (!key || !isSize(size)) {
      warn(`${url}: expected [width, height] in whole pixels`)
      continue
    }
    if (conflicts.has(key)) continue
    const known = table.get(key)
    if (known && (known[0] !== size[0] || known[1] !== size[1])) {
      table.delete(key)
      conflicts.add(key)
      warn(`${url}: another entry names the same image with a different size, so neither is used`)
      continue
    }
    table.set(key, [size[0], size[1]])
  }
  return table
}

// The markup is walked the way the HTML tokenizer reads it, so only real <img>
// start tags are touched: nothing inside comments, <script>, <style>,
// <textarea> and the other text-only elements, or attribute values.
const isSpace = c => c === ' ' || c === '\n' || c === '\t' || c === '\f' || c === '\r'
const isLetter = c => /^[a-zA-Z]$/.test(c || '')
const TEXT_ONLY = ['iframe', 'noembed', 'noframes', 'noscript', 'script', 'style', 'textarea', 'title', 'xmp']
const TEXT_END = new Map(TEXT_ONLY.map(name => [name, new RegExp(`</${name}[\\t\\n\\f\\r />]`, 'gi')]))
const COMMENT_END = /--!?>/g

// Index just after `token` from `from` on, or -1 when the document ends first.
function after (html, token, from) {
  const at = html.indexOf(token, from)
  return at < 0 ? -1 : at + token.length
}

function search (pattern, html, from, end) {
  pattern.lastIndex = from
  const match = pattern.exec(html)
  return match ? (end ? match.index + match[0].length : match.index) : -1
}

// Comments (including the abrupt <!--> and <!--->), CDATA and declarations.
function skipDeclaration (html, at) {
  if (!html.startsWith('<!--', at)) return after(html, html.startsWith('<![CDATA[', at) ? ']]>' : '>', at + 2)
  if (html[at + 4] === '>') return at + 5
  if (html.startsWith('->', at + 4)) return at + 6
  return search(COMMENT_END, html, at + 4, true)
}

// The tag at html[at] ("<name" or "</name"): its lowercase name, whether it
// closes, the index after its ">" and the first value of each attribute name.
// Quotes only count around a value, and "/" separates attributes. null when
// the document ends inside the tag, which a browser drops.
function readTag (html, at) {
  const closing = html[at + 1] === '/'
  let i = at + (closing ? 2 : 1)
  const start = i
  while (i < html.length && !isSpace(html[i]) && html[i] !== '/' && html[i] !== '>') i++
  const tag = { name: html.slice(start, i).toLowerCase(), closing, attributes: new Map() }
  while (i < html.length) {
    if (html[i] === '>') return Object.assign(tag, { end: i + 1 })
    if (isSpace(html[i]) || html[i] === '/') { i++; continue }
    // A name runs to a space, "/", ">" or "=", and may start with "=".
    const nameStart = i++
    while (i < html.length && !isSpace(html[i]) && html[i] !== '/' && html[i] !== '>' && html[i] !== '=') i++
    const name = html.slice(nameStart, i).toLowerCase()
    let value = ''
    let j = i
    while (isSpace(html[j])) j++
    if (html[j] === '=') {
      j++
      while (isSpace(html[j])) j++
      if (html[j] === '"' || html[j] === '\'') {
        const close = html.indexOf(html[j], j + 1)
        if (close < 0) return null
        value = html.slice(j + 1, close)
        j = close + 1
      } else {
        const valueStart = j
        while (j < html.length && !isSpace(html[j]) && html[j] !== '>') j++
        value = html.slice(valueStart, j)
      }
      i = j
    }
    // Like a browser, the first of two same-named attributes counts.
    if (!tag.attributes.has(name)) tag.attributes.set(name, value)
  }
  return null
}

// The sized start tag, or undefined to keep it. An image keeps its own markup
// when it has no src, sets width or height (even only one of them), opts out
// with data-no-size, or sits in a <picture> whose sources may differ in shape.
function sizeImage (source, { attributes }, table) {
  if (attributes.has('width') || attributes.has('height') || attributes.has('data-no-size')) return
  const src = decodeEntities(attributes.get('src') || '').trim()
  const size = src && table.get(sizeKey(src))
  if (size) return `${source.slice(0, 4)} width="${size[0]}" height="${size[1]}" ${MARKER}${source.slice(4)}`
}

// Adds width, height and the marker to each listed <img>; every other byte of
// the markup stays as it was.
function addImageSizes (html, table) {
  if (typeof html !== 'string' || !table || !table.size) return html
  let result = ''
  let copied = 0
  let pictures = 0
  let at = 0
  while (at >= 0 && (at = html.indexOf('<', at)) >= 0) {
    const next = html[at + 1]
    if (next === '!') {
      at = skipDeclaration(html, at)
    } else if (next === '?' || (next === '/' && !isLetter(html[at + 2]))) {
      at = after(html, '>', at + 2)
    } else if (isLetter(next) || next === '/') {
      const tag = readTag(html, at)
      if (!tag) break
      if (tag.name === 'picture') pictures = Math.max(0, pictures + (tag.closing ? -1 : 1))
      const sized = tag.name === 'img' && !tag.closing && !pictures && sizeImage(html.slice(at, tag.end), tag, table)
      if (sized) {
        result += html.slice(copied, at) + sized
        copied = tag.end
      }
      at = tag.end
      if (tag.closing) continue
      if (tag.name === 'plaintext') break
      if (TEXT_END.has(tag.name)) at = search(TEXT_END.get(tag.name), html, at, false)
    } else {
      at++
    }
  }
  return copied ? result + html.slice(copied) : html
}

module.exports = { addImageSizes, sizeKey, sizeTable }
