'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const { createMinifier, OPTIONS } = require('../lib/minify-js')
const { file, loadHexo, read, root, walk } = require('./helpers')

const theme = path.join(root, path.sep)
let terser = null
try { terser = require('terser') } catch {}

test('only the theme\'s own scripts are minified; a failure ships the script as written', async () => {
  const calls = []
  const warnings = []
  const fake = {
    minify: async (code, options) => {
      calls.push(options)
      if (code.includes('BROKEN')) throw new Error('Unexpected token')
      return { code: code.replace(/\s+/g, ' ').trim() }
    }
  }
  const minify = createMinifier(fake, { themeDir: () => theme, warn: (...args) => warnings.push(args) })
  const js = 'var a = 1\n\nvar b = 2\n'

  assert.equal(await minify(js, { path: file('source/js/main.js') }), 'var a = 1 var b = 2')
  assert.equal(await minify(js, { path: file('source/js/search/local-search.js') }), 'var a = 1 var b = 2')
  for (const other of [file('source/js/vendor.min.js'), file('scripts/helpers/page.js'), '/blog/source/js/site.js', '']) {
    assert.equal(await minify(js, { path: other }), js, other)
  }
  assert.equal(await minify(js), js)
  assert.deepEqual(calls, [OPTIONS, OPTIONS])
  assert.deepEqual(OPTIONS, { toplevel: false, format: { comments: 'some' } })

  // An unchanged script is not minified again on the next render.
  await minify(js, { path: file('source/js/main.js') })
  assert.equal(calls.length, 2)

  assert.equal(await minify('BROKEN(', { path: file('source/js/a.js') }), 'BROKEN(')
  assert.equal(await minify('BROKEN{', { path: file('source/js/b.js') }), 'BROKEN{')
  assert.deepEqual(warnings, [[path.join('source', 'js', 'a.js'), 'Unexpected token']])

  const legacy = createMinifier({ minify: () => ({ error: new Error('old terser') }) }, { themeDir: theme })
  assert.equal(await legacy(js, { path: file('source/js/main.js') }), js)
  assert.equal(await createMinifier(null, { themeDir: theme })(js, { path: file('source/js/main.js') }), js)
})

test('the filter is registered only when the site has terser installed', () => {
  const { filters } = loadHexo('scripts/filters/minify_js.js', { theme_dir: theme, log: { warn () {} } })
  assert.equal(typeof filters['after_render:js'], terser ? 'function' : 'undefined')
})

// The same globals and API before and after minification.
function settingsApi (source) {
  const sandbox = { document: { readyState: 'loading', addEventListener () {} }, matchMedia: () => ({ matches: false, addEventListener () {} }) }
  sandbox.window = sandbox
  vm.runInNewContext(source, sandbox)
  return { api: Object.keys(sandbox.ToyboxSettings).sort(), dictionaries: JSON.parse(JSON.stringify(sandbox.ToyboxSettings.dictionaries)) }
}

function utilsApi (source) {
  const document = { readyState: 'complete', head: { appendChild () {} }, createElement: () => ({}), querySelectorAll: () => [], addEventListener () {} }
  const sandbox = { document, GLOBAL_CONFIG: {} }
  sandbox.window = sandbox
  vm.runInNewContext(source + '\nthis.btf = btf', sandbox)
  return Object.keys(sandbox.btf).sort()
}

test('minified theme scripts still parse, keep license comments and load with the same API', { skip: !terser && 'terser is not installed' }, async () => {
  const minify = createMinifier(terser, { themeDir: theme, warn: (name, message) => assert.fail(`${name}: ${message}`) })
  const scripts = walk('source/js', /\.js$/)
  assert.ok(scripts.length >= 10)
  const minified = {}
  for (const relative of scripts) {
    const source = read(relative)
    const output = await minify(source, { path: file(relative) })
    assert.ok(output.length < source.length * 0.8, `${relative} did not shrink`)
    assert.doesNotThrow(() => new vm.Script(output, { filename: relative }), relative)
    const licenses = source.match(/\/\*![\s\S]*?\*\//g) || []
    licenses.forEach(comment => assert.ok(output.includes(comment), `${relative} lost ${comment}`))
    minified[relative] = output
  }

  const settings = path.join('source', 'js', 'toybox-settings.js')
  assert.deepEqual(settingsApi(minified[settings]), settingsApi(read(settings)))
  const utils = path.join('source', 'js', 'utils.js')
  assert.deepEqual(utilsApi(minified[utils]), utilsApi(read(utils)))
})
