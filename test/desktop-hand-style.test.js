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
  assert.ok(limits && +limits[1] >= 240 && +limits[2] <= 300)
  // The silhouette is set by an upright 0.63 card, wider-looking 0.72 neighbours,
  // and a bottom pivot that lowers each successive pair without lifting the feet.
  assert.match(track['--hand-height'], /var\(--hand-width\) \/ \.63/)
  assert.equal(track['align-items'], 'flex-end')
  assert.equal(shell['transform-origin'], 'center bottom')
  assert.match(shell.height, /1 - \.125 \* var\(--hand-rest\)/)
  assert.match(shell.rotate, /2\.1deg/)
  assert.match(shell.translate, /--hand-spread/)
  assert.equal(shell.flex, '0 0 var(--hand-width)')
  assert.equal(track.gap, '0')
  assert.equal(declarations(media.rules, card + ' + .recent-post-item')['margin-left'], 'calc(0px - var(--hand-overlap))')
  assert.match(shell.rotate, /--hand-rank/)
  assert.match(shell['--hand-rank'], /--hand-side.*--hand-depth/)
  assert.match(shell.scale, /--hand-radius/)
  assert.match(shell['--hand-radius'], /--hand-depth/)

  const tilt = parse(read('source/css/cartridge-tilt.css')).stylesheet.rules.find(rule => rule.media?.includes('prefers-reduced-motion: no-preference'))
  const active = declarations(tilt.rules, card + '.is-tilting')
  assert.match(active.transform, /perspective\(.*rotateX\(.*rotateY\(/)
  assert.match(shell['--cartridge-layer'], /--hand-layer/)
  assert.equal(shell['z-index'], 'var(--cartridge-layer)')
  assert.equal(active['z-index'], 'var(--cartridge-layer, 3)')
})

test('a five-card hand draws the selected slot upright and keeps the other four fanned in place', () => {
  const desktop = '(min-width: 1024px) and (hover: hover) and (pointer: fine)'
  const media = parse(read('source/css/home-toybox.css')).stylesheet.rules.find(rule => rule.media === desktop)
  const { rules } = media.rules.find(rule => rule.supports === 'selector(:has(*))')
  const track = '.toybox-card-track'
  for (const [selector, rank] of [[':first-child', -2], [':nth-child(2)', -1], [':nth-child(4)', 1], [':nth-child(5)', 2]]) {
    assert.equal(Number(declarations(rules, track + ' > ' + selector)['--fan-slot']), rank)
  }
  const edge = declarations(rules, track + ':has(> .toybox-featured:last-child)')
  const neighbour = declarations(rules, track + ':has(> .toybox-featured:nth-child(4))')
  assert.equal(edge['--fan-step'], declarations(rules, track + ':has(> .toybox-featured:first-child)')['--fan-step'])
  assert.equal(neighbour['--fan-step'], declarations(rules, track + ':has(> .toybox-featured:nth-child(2))')['--fan-step'])
  assert.ok(!rules.some(rule => rule.selectors?.some(s => s.includes(':has(> .toybox-featured:nth-child(3))'))))
  const five = declarations(rules, 'body.toybox-home:not(.toybox-paper) #recent-posts ' + track + ':has(> :nth-child(5):last-child) > .recent-post-item')
  assert.equal(five['--hand-rank'], 'calc(var(--fan-slot, 0) * var(--hand-rest))')
  assert.match(five['--hand-inset'], /-1 .*--fan-slot.*--fan-step/)
  assert.match(five['--hand-title-gutter'], /--fan-step/)
  assert.equal(five['--hand-wrap-idle'], 'var(--hand-rest)')
})

test('a five-card desktop hand reserves room for both painted edges', () => {
  const css = parse(read('source/css/home-toybox.css')).stylesheet
  const desktop = css.rules.find(rule => rule.media === '(min-width: 1024px) and (hover: hover) and (pointer: fine)')
  const row = 'body.toybox-home:not(.toybox-paper) .toybox-card-row[data-toybox-count="5"]'
  const track = row + ' > .toybox-card-track'
  const supports = desktop.rules.find(rule => rule.supports === '(width: 1cqi)')
  assert.equal(declarations(desktop.rules, row)['max-width'], '1360px')
  assert.equal(declarations(desktop.rules, track)['--hand-width'], 'min(300px, 20.8vw)')
  assert.equal(declarations(supports.rules, track)['--hand-width'], 'min(300px, 22.3cqi)')
  assert.match(read('layout/index.pug'), /\.toybox-card-row\(data-toybox-count=page\.posts\.length\)/)

  const base = declarations(desktop.rules, 'body.toybox-home:not(.toybox-paper) .toybox-card-track')
  function widthOffset(property, width) {
    const match = /^calc\(var\(--hand-width\) \* ([.\d]+) \+ ([\d.]+)px\)$/.exec(base[property])
    assert.ok(match, property)
    return width * Number(match[1]) + Number(match[2])
  }
  // Project the outer top corner around its bottom pivot in the centre selection.
  const angle = 4.2 * Math.PI / 180
  for (const rowWidth of [976, 1180, 1280, 1360]) {
    const width = Math.min(300, rowWidth * 0.223)
    const step = width - widthOffset('--hand-overlap', width)
    const idleHeight = width / .63 * .875
    const corner = .94 * (width / 2 * Math.cos(angle) + idleHeight * Math.sin(angle))
    const halfSpan = 2 * step + widthOffset('--hand-spread', width) + corner
    assert.ok(rowWidth / 2 - halfSpan >= 14, `${rowWidth}px must fit the rotated corners and shadows`)
  }
})

test('selecting a desktop cartridge preserves its cover, label and action slots', () => {
  const desktop = '(min-width: 1024px) and (hover: hover) and (pointer: fine)'
  const { rules } = parse(read('source/css/home-toybox.css')).stylesheet
  const hand = rules.find(rule => rule.media === desktop)
  const card = 'body.toybox-home:not(.toybox-paper) #recent-posts .recent-post-item'
  const cover = declarations(hand.rules, card + ' .post_cover')
  const sticker = declarations(hand.rules, card + ' .recent-post-info')
  const title = declarations(hand.rules, card + ' .article-title')
  const date = declarations(hand.rules, card + ' .article-meta-wrap')

  assert.equal(cover.flex, '0 0 ' + cover.height)
  assert.equal(sticker.display, 'grid')
  assert.match(sticker['grid-template-rows'], /^auto auto minmax\(0, 1fr\) minmax\(44px, auto\)$/)
  assert.equal(title.width, date.width)
  assert.doesNotMatch(title.width, /--hand-side/)
  assert.match(title.translate, /--hand-side/)
  assert.equal(title.padding, '0')
  assert.equal(declarations(hand.rules, card + ' .content')['grid-row'], '3')
  assert.equal(declarations(hand.rules, card + ' .toybox-open-button')['grid-row'], '4')
  assert.ok(!hand.rules.some(rule => rule.selectors?.some(s => s.includes('toybox-featured') && /\.(post_cover|recent-post-info|article-title|article-meta-wrap)$/.test(s))))
})

test('a desktop selection can reveal both overlapping edges independently while motion is enabled', () => {
  const { rules } = parse(read('source/css/home-toybox.css')).stylesheet
  const animated = rules.find(rule => rule.media?.includes('min-width: 1024px') && rule.media.includes('prefers-reduced-motion: no-preference'))
  const card = 'body.toybox-home:not(.toybox-paper) #recent-posts .toybox-stage:not(.toybox-motion-off) .recent-post-item'
  for (const edge of ['left', 'right']) {
    const attribute = `[data-hand-reveal-${edge}]`
    const reveal = declarations(animated.rules, card + attribute)
    assert.equal(reveal['clip-path'], 'inset(-32px var(--hand-cut-right) -24px var(--hand-cut-left))')
    assert.equal(reveal.animation, 'var(--hand-reveal-left, none) var(--motion-fast) ease-out, var(--hand-reveal-right, none) var(--motion-fast) ease-out')
    const cut = `--hand-cut-${edge}`
    assert.deepEqual(declarations(rules, '@property ' + cut), {
      syntax: '"<length>"', inherits: 'false', 'initial-value': '-20px'
    })
    const name = `toybox-hand-reveal-${edge}`
    assert.equal(declarations(animated.rules, '.recent-post-item' + attribute)[`--hand-reveal-${edge}`], name)
    const [start, end] = rules.find(rule => rule.name === name).keyframes
    assert.deepEqual(start.declarations.map(d => [d.property, d.value]), [
      [cut, `var(--hand-reveal-start-${edge}, 0px)`]
    ])
    assert.deepEqual(end.declarations.map(d => [d.property, d.value]), [[cut, '-20px']])
  }
})
