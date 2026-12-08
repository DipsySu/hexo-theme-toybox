'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { compile, read, walk } = require('./helpers')

const THEME = 'source/css/toybox-theme.css'

// Every style rule with the at-rules around it, in source order.
function rules (source) {
  const found = []
  const open = []
  let text = ''
  for (const char of source.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (char === '{') {
      open.push(text.trim())
      text = ''
    } else if (char === '}') {
      const head = open.pop()
      if (!head.startsWith('@')) found.push({ at: open.slice(), selectors: head.split(/\s*,\s*/), body: text })
      text = ''
    } else {
      text += char
    }
  }
  return found
}

// The last value a rule gives the property, if any.
function declared (rule, property) {
  return rule.body.split(';').map(part => part.trim()).filter(part => part.startsWith(property + ':'))
    .map(part => part.slice(property.length + 1).trim()).pop()
}

const all = rules(read(THEME))
const applies = (rule, screen) => rule.at.every(at => screen.includes(at))

// The last value the rules naming this exact selector give the property on this screen.
function value (screen, selector, property) {
  return all.filter(rule => applies(rule, screen) && rule.selectors.includes(selector))
    .map(rule => declared(rule, property)).filter(Boolean).pop()
}

// The media queries that hold on each screen (the top level holds everywhere).
const SCREENS = {
  desktop: ['@media (hover: hover)'],
  phone: ['@media (max-width: 1180px)', '@media (max-width: 900px)', '@media (max-width: 680px)', '@media (any-pointer: coarse)'],
  landscape: ['@media (max-width: 1180px)', '@media (max-width: 900px)', '@media (max-height: 500px)', '@media (max-width: 900px) and (max-height: 600px)', '@media (max-width: 900px) and (max-height: 500px)', '@media (any-pointer: coarse)']
}

// The scroll margins in this file are set on "body.<classes> <box> <subject>" selectors, apart from the
// non-article skip targets: that shape is all the cascade below has to match.
const SHAPE = /^body((?:\.[\w-]+)+) (#[\w-]+|\.[\w-]+) (\*|[a-z][a-z0-9]*)$/

function specificity (selector) {
  const [, classes, box, subject] = selector.match(SHAPE)
  const ids = box.startsWith('#') ? 1 : 0
  const names = classes.split('.').length - 1 + (box.startsWith('.') ? 1 : 0)
  return ids * 10000 + names * 100 + 1 + (subject === '*' ? 0 : 1)
}

// The scroll-margin-top an element of an article gets: the most specific matching rule, the later one on a tie.
function margin ({ body, box, tag }, screen) {
  let best = null
  for (const rule of all) {
    const own = declared(rule, 'scroll-margin-top')
    if (!own || !applies(rule, screen)) continue
    for (const selector of rule.selectors) {
      const match = selector.match(SHAPE)
      if (!match || match[2] !== box || (match[3] !== '*' && match[3] !== tag)) continue
      if (!match[1].split('.').slice(1).every(name => body.includes(name))) continue
      if (!best || specificity(selector) >= best.weight) best = { weight: specificity(selector), own }
    }
  }
  if (!best) return undefined
  return best.own === 'var(--reader-top)' ? value(screen, 'body.toybox-post', '--reader-top') : best.own
}

test('keyboard focus in an article stops below the pinned nav and the reading toolbar', () => {
  for (const rule of all.filter(rule => declared(rule, 'scroll-margin-top'))) {
    for (const selector of rule.selectors) assert.ok(SHAPE.test(selector) || /#(content-inner|error-wrap)$/.test(selector), selector)
  }
  // The offset is the nav, the sticky toolbar under it and a little room, and only body.toybox-post sets it.
  const nav = parseFloat(value([], 'body.toybox-post', '--reader-nav-height'))
  assert.equal(value([], '.toybox-reader-toolbar', 'top'), 'var(--reader-nav-height)')
  const toolbar = parseFloat(value([], '.toybox-reader-toolbar', 'min-height')) + parseFloat(value([], '.toybox-reader-toolbar', 'border-bottom'))
  const top = parseFloat(value([], 'body.toybox-post', '--reader-top'))
  assert.ok(top >= nav + toolbar, `${top}px clears ${nav}px of nav and ${toolbar}px of toolbar`)
  assert.deepEqual(all.filter(rule => declared(rule, '--reader-top')).flatMap(rule => rule.selectors), ['body.toybox-post', 'body.toybox-post'])
  // Short screens let the nav and the toolbar scroll away with the page.
  assert.equal(value(SCREENS.landscape, 'body.toybox-post #page-header #nav', 'position'), 'absolute')
  assert.equal(value(SCREENS.landscape, '.toybox-reader-toolbar', 'position'), 'static')

  // Everything the reader can focus in the header, the text and the footer (links, buttons, overflowing code) stops
  // at that offset, or 16px down where nothing covers the page. Headings keep the margins the contents jumps read.
  const reading = ['toybox-theme', 'toybox-post']
  const focusMode = [...reading, 'read-mode']
  const cases = [
    ['desktop', reading, '164px', '180px'],
    ['phone', reading, '164px', '180px'],
    ['landscape', reading, '16px', '24px'],
    // Reading mode hides the nav (toybox-theme.css), the toolbar and the footer (readmode.styl).
    ['desktop', focusMode, '16px', '24px'],
    ['phone', focusMode, '16px', '24px'],
    ['landscape', focusMode, '16px', '24px']
  ]
  for (const [screen, body, offset, heading] of cases) {
    const label = `${screen}${body.includes('read-mode') ? ', reading mode' : ''}`
    const boxes = body.includes('read-mode') ? ['#post-info', '#article-container'] : ['#post-info', '#article-container', '.toybox-article-footer']
    for (const box of boxes) {
      for (const tag of ['a', 'button', 'table']) assert.equal(margin({ body, box, tag }, SCREENS[screen]), offset, `${label}: ${box} ${tag}`)
    }
    for (const tag of ['h2', 'h6']) assert.equal(margin({ body, box: '#article-container', tag }, SCREENS[screen]), heading, `${label}: ${tag}`)
  }
  assert.match(read('source/css/_mode/readmode.styl'), /#post > \*:not\(#post-info\):not\(\.post-content\):not\(\.pixel-manual-body\),[^{}]*display: none !important/)
  assert.match(read(THEME), /^body\.toybox-post\.read-mode #page-header \{ display: none !important; \}$/m)
})

test('articles get no root scroll padding, which would add to every heading\'s own margin', () => {
  for (const rule of all.filter(rule => declared(rule, 'scroll-padding-top') || declared(rule, 'scroll-padding'))) {
    for (const selector of rule.selectors) assert.match(selector, /^html:has\(> body\.toybox-theme:not\(\.toybox-post\) /, selector)
  }
  for (const name of walk('source/css', /\.(css|styl)$/)) {
    if (name !== THEME) assert.doesNotMatch(read(name), /scroll-padding/, name)
  }
})

test('the reading toolbar and the contents sit outside the article, so taking focus never scrolls them', () => {
  // Both stay in view (sticky, or open over the page): a scroll margin would move the page under them.
  const html = compile('layout/includes/post/reader.pug')({
    showToc: true,
    tocHtml: '<ol class="toc"><li><a class="toc-link" href="#one">One</a></li></ol>',
    theme: { toc: {}, readmode: true },
    page: { content: '<h2 id="one">One</h2><p>Body</p>' },
    toybox_image_sizes: html => html,
    _p: key => key
  })
  const article = html.indexOf('<article')
  assert.ok(article > html.indexOf('class="toybox-reader-toolbar"'))
  assert.ok(article > html.indexOf('id="card-toc"'))
  assert.ok(html.endsWith('<article class="post-content" id="article-container"><h2 id="one">One</h2><p>Body</p></article></div>'))
})
