'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const { file, read } = require('./helpers')
const css = read('source/css/paper-stage.css')

test('paper skin is server-selected and cartridge remains an unmodified fallback', () => {
  const layout = read('layout/includes/layout.pug')
  assert.match(layout, /theme\.toybox && theme\.toybox\.appearance === 'paper'/)
  assert.match(layout, /toyboxPaper \? ' toybox-paper' : ''/)
  assert.match(read('_config.yml'), /appearance: paper/)
})

test('paper backdrop is a bundled viewport background, not a scrolling content layer', () => {
  assert.match(css, /\.toybox-paper \.toybox-card-row\s*{[^}]*url\('\.\.\/img\/paper-stage\/meadow\.jpg'\)/s)
  assert.match(css, /background-attachment: scroll/)
  assert.ok(fs.statSync(file('source/img/paper-stage/meadow.jpg')).size < 600000)
  assert.doesNotMatch(read('layout/index.pug'), /toybox-paper-scenery/)
})

test('paper backdrop ships WebP with a JPEG fallback and a 960 px copy for 1x phones', () => {
  const row = css.match(/\.toybox-paper \.toybox-card-row\s*{([^}]*)}/s)[1]
  // The shorthand keeps the JPEG for browsers that drop the image-set() line after it.
  assert.ok(row.indexOf("url('../img/paper-stage/meadow.jpg')") < row.indexOf('image-set('))
  assert.match(row, /background-image: image-set\(url\('\.\.\/img\/paper-stage\/meadow\.webp'\) type\('image\/webp'\), url\('\.\.\/img\/paper-stage\/meadow\.jpg'\) type\('image\/jpeg'\)\);/)
  const phone = css.slice(css.indexOf('@media (max-width: 680px)'))
  assert.match(phone, /\.toybox-card-row { background-image: image-set\(url\('\.\.\/img\/paper-stage\/meadow-960\.webp'\) type\('image\/webp'\) 1x, url\('\.\.\/img\/paper-stage\/meadow\.webp'\) type\('image\/webp'\) 2x, url\('\.\.\/img\/paper-stage\/meadow\.jpg'\) type\('image\/jpeg'\)\); }/)

  // Byte budgets: the old 452 KB JPEG was most of the paper home page.
  const size = name => fs.statSync(file('source/img/paper-stage/' + name)).size
  assert.ok(size('meadow.webp') < 160000)
  assert.ok(size('meadow-960.webp') < 60000)
  assert.ok(size('meadow.jpg') < 200000)
  const webp = fs.readFileSync(file('source/img/paper-stage/meadow-960.webp'))
  assert.equal(webp.toString('ascii', 0, 4) + webp.toString('ascii', 8, 12), 'RIFFWEBP')
})

test('paper skin preserves themes, motion preferences and touch target sizes', () => {
  assert.match(css, /\[data-theme='dark'\] body\.toybox-paper/)
  assert.match(css, /background-blend-mode: multiply/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(css, /\.toybox-card-arrow {[^}]*width: 44px; min-height: 44px;/)
  assert.match(css, /@media \(max-width: 680px\)/)
  assert.match(css, /flex-basis: min\(280px, calc\(100vw - 76px\)\)/)
  assert.match(css, /data-toybox-page-direction='previous'.*animation-name: paper-scene-return/)
})
