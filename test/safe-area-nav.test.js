'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { read } = require('./helpers')

const css = read('source/css/toybox-theme.css')

// The declarations of a one-line rule.
function declarations (line) {
  const body = line.slice(line.indexOf('{') + 1, line.lastIndexOf('}'))
  return Object.fromEntries(body.split(';').map(part => part.trim()).filter(Boolean).map(part => [part.slice(0, part.indexOf(':')).trim(), part.slice(part.indexOf(':') + 1).trim()]))
}

test('on short screens the scrolling nav reaches over the safe-area padding to the screen edges', () => {
  // The short-screen block that lets the bar scroll away (other blocks share the query).
  let short = ''
  for (let start = css.indexOf('@media (max-height: 500px) {'); start >= 0 && !short; start = css.indexOf('@media (max-height: 500px) {', start + 1)) {
    const block = css.slice(start, css.indexOf('\n}', start))
    if (block.includes('{ position: absolute; }')) short = block
  }
  const lines = short.split('\n').map(line => line.trim())
  const absolute = lines.find(line => line.endsWith('{ position: absolute; }'))
  const selectors = absolute.slice(0, absolute.indexOf(' {'))
  assert.equal(selectors, 'body.toybox-theme #page-header.fixed #nav, body.toybox-post #page-header #nav')

  // An absolute bar sits in #page-header, inside #body-wrap's safe-area padding, while the brand and the menus keep
  // the insets the pinned bar needs: without reaching back, a landscape phone moved them in twice and showed the
  // desk beside the bar. Every absolute state reaches back, in its own rule (core-runtime.test.js reads the line above).
  const reach = lines.find(line => line.startsWith(selectors + ' {') && line !== absolute)
  assert.ok(reach, 'the absolute bar reaches the screen edges')
  const reaching = declarations(reach)
  assert.deepEqual(reaching, {
    left: 'calc(0px - env(safe-area-inset-left))',
    width: 'calc(100% + env(safe-area-inset-left) + env(safe-area-inset-right))'
  })
  // Where every inset is 0 (portraits, desktops) nothing moves. An engine without env() drops both declarations and
  // keeps left: 0 and the full width; a width: auto beside them would survive and shrink the bar to its contents.
  const bare = value => value.replace(/env\(safe-area-inset-(left|right)\)/g, '0px')
  assert.equal(bare(reaching.left), 'calc(0px - 0px)')
  assert.equal(bare(reaching.width), 'calc(100% + 0px + 0px)')
  const base = declarations(css.split('\n').find(line => line.startsWith('body.toybox-theme #page-header #nav {')))
  assert.equal(base.left, '0')
  assert.equal(base.width, '100%')

  // The brand and the menus are moved in once, by the bar's own insets, the same as on the pinned bar.
  for (const [child, property, side] of [['#blog-info', 'margin-left', 'left'], ['#menus', 'margin-right', 'right']]) {
    const inset = css.split('\n').find(line => line.startsWith(`body.toybox-theme #page-header.fixed #nav ${child}, body.toybox-post #page-header #nav ${child} {`))
    assert.equal(declarations(inset)[property], `env(safe-area-inset-${side})`, child)
    assert.doesNotMatch(short, new RegExp(`${child} \\{[^}]*${property}`), child)
  }
})
