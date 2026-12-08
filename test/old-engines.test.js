'use strict'

// Engines without svh, inset, :is() or :has() (older Android WebViews, iOS before 15.4) drop the whole declaration
// or rule they cannot parse. These checks keep each such use behind a fallback the old engine can still apply.

const assert = require('node:assert/strict')
const test = require('node:test')
const { read } = require('./helpers')

const FILES = [
  'source/css/toybox-theme.css',
  'source/css/toybox-settings.css',
  'source/css/paper-stage.css',
  'source/css/home-toybox.css',
  'source/css/cartridge-tilt.css'
]

// Flatten a stylesheet into rules: { selector, body, ancestors } where ancestors lists the enclosing at-rule preludes.
function rules (css) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out = []
  const stack = []
  let prelude = ''
  for (const char of source) {
    if (char === '{') {
      stack.push({ prelude: prelude.trim(), body: '' })
      prelude = ''
    } else if (char === '}') {
      const block = stack.pop()
      const ancestors = stack.map(entry => entry.prelude)
      if (!block.prelude.startsWith('@')) out.push({ selector: block.prelude, body: block.body + prelude, ancestors })
      prelude = ''
    } else if (stack.length && !stack[stack.length - 1].prelude.startsWith('@')) {
      stack[stack.length - 1].body += char
    } else {
      prelude += char
    }
  }
  return out
}

const declarations = body => body.split(';').map(item => item.trim()).filter(Boolean).map(item => {
  const colon = item.indexOf(':')
  return { name: item.slice(0, colon).trim(), value: item.slice(colon + 1).trim() }
})

test('every svh or dvh length follows a vh fallback, and svh custom properties wait for @supports', () => {
  for (const file of FILES) {
    for (const rule of rules(read(file))) {
      const list = declarations(rule.body)
      list.forEach((declaration, index) => {
        if (!/\d(?:s|d|l)vh\b/.test(declaration.value)) return
        const where = `${file}: ${rule.selector} { ${declaration.name} }`
        if (declaration.name.startsWith('--')) {
          // A custom property stores any value, so an old engine would carry the svh height to every var() use.
          assert.ok(rule.ancestors.some(at => /^@supports\s*\(height:\s*1svh\)/.test(at)), where + ' needs @supports (height: 1svh)')
          return
        }
        const previous = list[index - 1]
        assert.ok(previous && previous.name === declaration.name && !/\d(?:s|d|l)vh\b/.test(previous.value), where + ' needs a vh declaration first')
      })
    }
  }
})

test('the inset shorthand is spelled out as sides', () => {
  for (const file of FILES) {
    for (const rule of rules(read(file))) {
      for (const declaration of declarations(rule.body)) {
        assert.notEqual(declaration.name, 'inset', `${file}: ${rule.selector}`)
      }
    }
  }
})

test(':has() never shares a selector list, and :is() stays out of screen rules', () => {
  for (const file of FILES) {
    for (const rule of rules(read(file))) {
      const guarded = rule.ancestors.some(at => /^@supports\s+selector\(:has/.test(at))
      if (rule.selector.includes(':has(') && !guarded) {
        // One unknown selector drops the whole list, so the base selectors would be lost with it.
        assert.ok(!rule.selector.includes(','), `${file}: ${rule.selector}`)
      }
      if (rule.ancestors.some(at => /^@media print/.test(at))) continue
      assert.ok(!rule.selector.includes(':is('), `${file}: ${rule.selector}`)
    }
  }
})

test('without scroll-margin-top the contents fall back to the 180px offset the headings use', () => {
  const main = read('source/js/main.js')
  assert.equal((main.match(/scrollMarginTop\) \|\| 180\b/g) || []).length, 2)
  assert.doesNotMatch(main, /scrollMarginTop\) \|\| (?!180\b)\d+/)
  assert.match(read('source/css/toybox-theme.css'), /#article-container h6 \{[^}]*scroll-margin-top: 180px;/)
})
