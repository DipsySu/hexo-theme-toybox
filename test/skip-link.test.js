'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const pug = require('pug')
const stylus = require('stylus')
const yaml = require('js-yaml')
const { compile, file, read, settingsRuntime } = require('./helpers')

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

test('every skip target exists and takes focus without becoming a Tab stop', () => {
  assert.match(layout, /main#content-inner\.layout\(class=hideAside tabindex='-1'\)/)

  const reader = compile('layout/includes/post/reader.pug')({ showToc: false, theme: {}, page: { content: '<p>Body</p>' } })
  assert.match(reader, /<article class="post-content" id="article-container" tabindex="-1"><p>Body<\/p><\/article>/)

  const notFound = compile('layout/includes/404.pug')({
    theme: { error_404: {}, error_img: {} }, url_for: value => value, _p: key => key, toybox_text: key => key
  })
  assert.match(notFound, /^<div id="error-wrap" tabindex="-1">/)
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
  assert.match(link, /transform: translateY\(-150%\);/)
  assert.match(link, /transition: transform var\(--motion-fast\) var\(--ease-out\);/)
  assert.doesNotMatch(link, /box-shadow|\btop: -/)
  assert.match(rule('body.toybox-theme .toybox-skip-link:focus'), /box-shadow: var\(--shadow-panel\);\s*transform: none;/)
  assert.match(css, /@media print {\s*body\.toybox-theme \.toybox-skip-link {\s*display: none;/)
  assert.match(rule('#content-inner:focus,\n#article-container:focus,\n#error-wrap:focus'), /outline: none;/)
  assert.match(rule('body.toybox-post #article-container'), /scroll-margin-top: var\(--reader-top\);/)
})
