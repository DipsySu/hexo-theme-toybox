'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const stylus = require('stylus')
const yaml = require('js-yaml')
const { file, read } = require('./helpers')

const themeConfig = yaml.load(read('_config.yml'))
const RESERVE = /([^{}]*:not\(:has\(> ?\.highlight-tools\)\)::before)\{([^}]*)\}/

// The code block styles as Hexo renders them, for a theme config and site highlighter.
function codeCss (overrides = {}, { highlight = true, prismjs = false } = {}) {
  const config = Object.assign({}, themeConfig, overrides)
  return stylus("@import '_variables'\n@import '_highlight/highlight'\n")
    .set('filename', file('source/css/code-toolbar.styl'))
    .set('compress', true)
    .define('hexo-config', function (data) { return data.val.split('.').reduce((value, key) => value == null ? value : value[key], config) })
    .define('$highlight_enable', highlight)
    .define('$highlight_line_number', true)
    .define('$prismjs_enable', prismjs)
    .define('$prismjs_line_number', false)
    .render()
}

test('code blocks hold the post toolbar height until main.js inserts the toolbar', () => {
  const toolbar = read('source/css/toybox-theme.css').match(/body\.toybox-post #article-container \.highlight-tools \{[^}]*?[\s;]height: (\d+px)/)[1]
  const [, selector, declarations] = codeCss().match(RESERVE)
  assert.equal(selector, '.toybox-js body.toybox-post #article-container figure.highlight:not(:has(> .highlight-tools))::before')
  // Its own rule: an engine without :has() drops only this one.
  assert.doesNotMatch(selector, /,/)
  assert.match(declarations, new RegExp(`(^|;)height:${toolbar}(;|$)`))
  assert.match(declarations, /box-sizing:border-box/)
})

test('no space is held when the toolbar is off or Prism draws the code', () => {
  assert.doesNotMatch(codeCss({ highlight_copy: false, highlight_lang: false, highlight_shrink: 'none' }), RESERVE)
  assert.match(codeCss({ highlight_copy: true, highlight_lang: false, highlight_shrink: 'none' }), RESERVE)
  assert.match(codeCss({ highlight_copy: false, highlight_lang: false, highlight_shrink: false }), RESERVE)
  assert.doesNotMatch(codeCss({}, { highlight: false, prismjs: true }), RESERVE)
})

test('no space is held with highlight_height_limit, whose measure runs before the toolbar exists', () => {
  // main.js compares figure.offsetHeight with the limit before inserting the toolbar: a held
  // band would count as code and clamp blocks that fit.
  const limited = codeCss({ highlight_height_limit: 200 })
  assert.doesNotMatch(limited, RESERVE)
  assert.match(limited, /height:200px/)
  assert.match(codeCss({ highlight_height_limit: false }), RESERVE)
})
