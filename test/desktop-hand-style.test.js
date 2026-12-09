'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { parse } = require('@adobe/css-tools')
const { read } = require('./helpers')

function declarations (rules, selector) {
  const rule = rules.find(rule => rule.selectors?.includes(selector))
  assert.ok(rule, selector)
  return Object.fromEntries(rule.declarations.map(node => [node.property, node.value]))
}

test('a desktop hand uses equal card widths and retains its stacking order while a card tilts', () => {
  const desktop = '(min-width: 1024px) and (hover: hover) and (pointer: fine)'
  const media = parse(read('source/css/home-toybox.css')).stylesheet.rules.find(rule => rule.media === desktop)
  assert.ok(media, 'hand styles require a desktop mouse')
  const scope = 'body.toybox-home:not(.toybox-paper)'
  const card = scope + ' #recent-posts .recent-post-item'
  const track = declarations(media.rules, scope + ' .toybox-card-track')
  const shell = declarations(media.rules, card)
  const limits = /^clamp\((\d+)px, [^,]+, (\d+)px\)$/.exec(track['--hand-width'])
  assert.ok(limits && +limits[1] >= 270 && +limits[2] <= 300)
  assert.equal(shell.flex, '0 0 var(--hand-width)')
  assert.equal(track.gap, '0')
  assert.equal(declarations(media.rules, card + ' + .recent-post-item')['margin-left'], 'calc(0px - var(--hand-overlap))')
  assert.match(shell.rotate, /--hand-side/)
  assert.match(shell.scale, /--hand-depth/)

  const tilt = parse(read('source/css/cartridge-tilt.css')).stylesheet.rules.find(rule => rule.media?.includes('prefers-reduced-motion: no-preference'))
  const active = declarations(tilt.rules, card + '.is-tilting')
  assert.match(active.transform, /perspective\(.*rotateX\(.*rotateY\(/)
  assert.match(shell['--cartridge-layer'], /--hand-layer/)
  assert.equal(shell['z-index'], 'var(--cartridge-layer)')
  assert.equal(active['z-index'], 'var(--cartridge-layer, 3)')
})
