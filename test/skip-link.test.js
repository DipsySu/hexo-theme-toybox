'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const pug = require('pug')
const stylus = require('stylus')
const yaml = require('js-yaml')
const { compile, evaluate, file, read, section, settingsRuntime } = require('./helpers')

const layoutFile = 'layout/includes/layout.pug'
const layout = read(layoutFile)
const skipLine = layout.match(/^ *(a\.toybox-skip-link\b.*)$/m)[1]
const renderSkip = pug.compile(skipLine, { filename: file(layoutFile) })

function skipLink ({ post = false, type } = {}) {
  return renderSkip({ page: { type }, is_post: () => post, _p: key => `[${key}]` })
}

test('the skip link is the first element of the body, ahead of the sidebar and nav', () => {
  const body = layout.slice(layout.indexOf('  body('))
  const children = body.split('\n').slice(1).filter(line => /^ {4}\S/.test(line) && !/^ {4}\/\/-/.test(line))
  assert.match(children[0], /^ {4}a\.toybox-skip-link\(/)
  assert.match(children[1], /partial\('includes\/sidebar'/)
})

test('the skip link jumps past the reader toolbar on articles and to the main content elsewhere', () => {
  assert.equal(skipLink({ post: true }), '<a class="toybox-skip-link" href="#article-container" data-toybox-i18n="common.skipToContent">[skip_to_content]</a>')
  assert.match(skipLink(), /href="#content-inner"/)
  assert.match(skipLink({ type: 'tags' }), /href="#content-inner"/)
  assert.match(skipLink({ type: '404' }), /href="#error-wrap"/)
})

test('every skip target exists without a lasting tabindex, so clicks on its text do not focus it', () => {
  assert.match(layout, /main#content-inner\.layout\(class=hideAside\)/)

  const reader = compile('layout/includes/post/reader.pug')({ showToc: false, theme: {}, page: { content: '<p>Body</p>' } })
  assert.match(reader, /<article class="post-content" id="article-container"><p>Body<\/p><\/article>/)

  const notFound = compile('layout/includes/404.pug')({
    theme: { error_404: {}, error_img: {} }, url_for: value => value, _p: key => key, toybox_text: key => key
  })
  assert.match(notFound, /^<div id="error-wrap">/)
})

// main.js's skip-link listener against a fake document; returns what it did.
function activate ({ target = fakeElement(), event: init = {}, href = '#content-inner' } = {}) {
  const listeners = []
  const link = { hash: href }
  const document = {
    getElementById: id => id === 'content-inner' ? target : null,
    addEventListener: (type, fn, capture) => listeners.push({ type, fn, capture }),
    removeEventListener: (type, fn, capture) => {
      const index = listeners.findIndex(item => item.type === type && item.fn === fn && item.capture === capture)
      if (index >= 0) listeners.splice(index, 1)
    }
  }
  const history = new Proxy({}, { get: () => { throw new Error('the skip link must not touch history') } })
  const location = new Proxy({}, { set: () => { throw new Error('the skip link must not navigate') } })
  evaluate(section('source/js/main.js', '// Skip link', '\n})') + '\n})', { document, history, location, window: { history, location } }, 'undefined')
  const click = listeners.find(item => item.type === 'click')
  assert.ok(click, 'main.js binds the skip link at load, not on DOMContentLoaded')
  listeners.splice(listeners.indexOf(click), 1)
  const event = Object.assign({
    target: { closest: selector => selector === '.toybox-skip-link' ? link : null },
    button: 0,
    defaultPrevented: false,
    preventDefault () { this.defaultPrevented = true }
  }, init)
  click.fn(event)
  return { event, target, listeners }
}

function fakeElement (attributes = {}) {
  const element = {
    attributes: Object.assign({}, attributes),
    calls: [],
    events: {},
    hasAttribute: name => name in element.attributes,
    setAttribute: (name, value) => { element.attributes[name] = String(value) },
    removeAttribute: name => { delete element.attributes[name] },
    addEventListener: (type, fn) => { element.events[type] = fn },
    removeEventListener: (type, fn) => { if (element.events[type] === fn) delete element.events[type] },
    // Copied: objects made inside the vm context fail deepStrictEqual on their prototype.
    focus: (...args) => element.calls.push(['focus', ...args.map(arg => ({ ...arg }))]),
    scrollIntoView: (...args) => element.calls.push(['scrollIntoView', ...args.map(arg => ({ ...arg }))])
  }
  return element
}

test('the skip link focuses its target in place, without a fragment navigation or history entry', () => {
  // A fragment navigation fires popstate, and the paginated home page reloads on popstate.
  const { event, target, listeners } = activate()
  assert.equal(event.defaultPrevented, true)
  assert.deepEqual(target.calls, [['focus', { preventScroll: true }], ['scrollIntoView']])
  assert.equal(target.attributes.tabindex, '-1')
  assert.deepEqual(listeners.map(item => [item.type, item.capture]), [['pointerdown', true]])

  target.events.blur()
  assert.equal(target.hasAttribute('tabindex'), false, 'Tab or a click elsewhere gives the target back its normal behaviour')
  assert.equal(target.events.blur, undefined)
  assert.equal(listeners.length, 0)
})

test('a pointer press after skipping releases the target before the press can focus it', () => {
  const { target, listeners } = activate()
  listeners[0].fn()
  assert.equal(target.hasAttribute('tabindex'), false)
  assert.equal(target.events.blur, undefined)
  assert.equal(listeners.length, 0)
})

test('the skip link keeps a target\'s own tabindex and leaves other clicks to the browser', () => {
  const own = activate({ target: fakeElement({ tabindex: '0' }) })
  assert.equal(own.event.defaultPrevented, true)
  assert.equal(own.target.attributes.tabindex, '0')
  assert.equal(own.target.events.blur, undefined)
  assert.equal(own.listeners.length, 0)

  for (const init of [{ button: 1 }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }]) {
    const result = activate({ event: init })
    assert.deepEqual(result.target.calls, [], JSON.stringify(init))
    assert.equal(result.target.hasAttribute('tabindex'), false)
  }
  const missing = activate({ href: '#gone' })
  assert.equal(missing.event.defaultPrevented, false, 'without its target the link stays a plain fragment link')
  const elsewhere = activate({ event: { target: { closest: () => null } } })
  assert.equal(elsewhere.event.defaultPrevented, false)
  assert.deepEqual(elsewhere.target.calls, [])
})

test('the skip link text matches in the language files and the runtime dictionaries', () => {
  const { dictionaries } = settingsRuntime().settings
  const expected = { 'en.yml': 'en', 'default.yml': 'en', 'zh-CN.yml': 'zh-CN', 'zh-TW.yml': 'zh-TW' }
  Object.entries(expected).forEach(([name, locale]) => {
    const text = yaml.load(read('languages/' + name)).skip_to_content
    assert.ok(text, name)
    assert.equal(text, dictionaries[locale]['common.skipToContent'], name)
  })
})

test('the skip link stays off screen until focused and is never printed', () => {
  const source = read('source/css/_page/common.styl')
  const css = stylus.render(source.slice(source.indexOf('// Skip link')))
  const rule = selector => {
    const match = css.match(new RegExp('(?:^|\\n)' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' {([^}]*)}'))
    assert.ok(match, `missing ${selector}`)
    return match[1]
  }

  const link = rule('body.toybox-theme .toybox-skip-link')
  assert.match(link, /position: fixed;/)
  // Under the search mask (1000), so a focused skip link never covers the open dialog.
  const zIndex = Number(link.match(/z-index: (\d+);/)[1])
  assert.ok(zIndex > 120 && zIndex < 1000, `z-index ${zIndex}`)
  assert.match(link, /transform: translateY\(-150%\);/)
  assert.match(link, /transition: transform var\(--motion-fast\) var\(--ease-out\);/)
  assert.doesNotMatch(link, /box-shadow|\btop: -/)
  assert.match(rule('body.toybox-theme .toybox-skip-link:focus'), /box-shadow: var\(--shadow-panel\);\s*transform: none;/)
  assert.match(css, /@media print {\s*body\.toybox-theme \.toybox-skip-link {\s*display: none;/)
  assert.match(rule('#content-inner:focus,\n#article-container:focus,\n#error-wrap:focus'), /outline: none;/)
  assert.match(rule('body.toybox-post #article-container'), /scroll-margin-top: var\(--reader-top\);/)
})
