'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { parse } = require('@adobe/css-tools')
const stylus = require('stylus')
const yaml = require('js-yaml')
const { file, read } = require('./helpers')

function postRules (enabled, alwaysShow = false) {
  const config = yaml.load(read('_config.yml'))
  config.anchor.button = { enable: enabled, always_show: alwaysShow }
  const css = stylus("@import '_variables'\n@import '_global/function'\n@import '_layout/post'\n")
    .set('filename', file('source/css/index.styl'))
    .define('hexo-config', data => data.val.split('.').reduce((value, key) => value == null ? value : value[key], config))
    .render()
  return parse(css).stylesheet.rules
}

function declarations (rules, selector) {
  const matching = rules.filter(rule => rule.selectors?.includes(selector))
  return Object.fromEntries(matching.flatMap(rule => rule.declarations
    .filter(node => node.type === 'declaration').map(node => [node.property, node.value])))
}

function mediaRules (rules, media) {
  return rules.filter(rule => rule.type === 'media' && rule.media === media).flatMap(rule => rule.rules)
}

const anchor = '#article-container a.headerlink'

test('enabled heading links have a pointer target and keyboard focus; disabled links are removed from tab order', () => {
  const rules = postRules(true)
  const target = declarations(rules, anchor)
  assert.match(target.display, /^(inline-)?(block|flex|grid)$/)
  for (const size of ['width', 'height']) {
    const value = target[size] || target['min-' + size]
    assert.match(value, /^\d+(?:\.\d+)?px$/)
    assert.ok(parseFloat(value) >= 44, `heading link ${size}: ${value}`)
  }
  assert.match(declarations(rules, anchor + ':focus-visible').outline, /\bsolid\b/)
  assert.equal(declarations(postRules(false), anchor).display, 'none')
})

test('on hover-capable devices the hidden heading glyph appears on heading hover and keyboard focus', () => {
  const rules = postRules(true)
  const icon = anchor + ':after'
  const hover = mediaRules(rules, '(hover: hover)')
  assert.equal(declarations(hover, icon).opacity, '0')
  assert.equal(declarations(hover, anchor + ':focus-visible:after').opacity, '1')
  assert.equal(declarations(hover, '#article-container h2:hover a.headerlink:after').opacity, '1')
  assert.notEqual(declarations(rules, icon).opacity, '0', 'touch has no hover')
  assert.notEqual(declarations(mediaRules(postRules(true, true), '(hover: hover)'), icon).opacity, '0', 'always-show setting')
  const forcedIcon = declarations(mediaRules(rules, '(forced-colors: active)'), icon)
  assert.equal(forcedIcon['forced-color-adjust'], 'none')
  assert.equal(forcedIcon['background-color'], 'LinkText')
})

test('paper gives the unselected card title a full line and hides its date on the shortest racks', () => {
  const rules = parse(read('source/css/paper-stage.css')).stylesheet.rules
  const card = 'body.toybox-paper.toybox-home #recent-posts .recent-post-item:not(.toybox-featured)'
  const narrow = rules.find(rule => rule.type === 'media' && declarations(rule.rules, card + ' .article-title')['-webkit-line-clamp'] === '1')
  assert.ok(narrow, 'single-line title rule for unselected paper cards')
  const maxHeight = /max-height:\s*(\d+)px/.exec(narrow.media)
  assert.ok(maxHeight && +maxHeight[1] >= 320 && +maxHeight[1] <= 440, `short landscape media: ${narrow.media}`)
  assert.equal(declarations(narrow.rules, card + ' .article-meta-wrap').display, 'none')
})

test('selected titles reserve two lines where short racks still show their covers', () => {
  const media = '(max-width: 1180px) and (min-height: 441px) and (max-height: 600px), (max-width: 680px) and (min-height: 601px) and (max-height: 740px)'
  for (const [file, body, selectedBody] of [
    ['home-toybox.css', 'body.toybox-home', 'body.toybox-home:not(.toybox-paper)'],
    ['paper-stage.css', 'body.toybox-paper.toybox-home', 'body.toybox-paper.toybox-home']
  ]) {
    const rules = parse(read('source/css/' + file)).stylesheet.rules
    const title = declarations(rules, body + ' #recent-posts .article-title')
    const selected = declarations(mediaRules(rules, media), selectedBody + ' #recent-posts .toybox-featured .article-title')
    assert.equal(selected['min-height'], (2 * Number(title['line-height'])) + 'em', file)
  }
})
