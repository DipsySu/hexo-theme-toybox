/** Minify the theme's own scripts when the site has terser installed. */

'use strict'

const { createMinifier } = require('../../lib/minify-js')

// Optional: `npm install terser` in the site turns this on; without it the
// scripts ship as written. Their ?v= stays the hash of the source file.
let terser = null
try {
  terser = require('terser')
} catch {}

if (terser) {
  hexo.extend.filter.register('after_render:js', createMinifier(terser, {
    themeDir: () => hexo.theme_dir,
    warn: (file, message) => hexo.log.warn('toybox: %s was not minified (%s); it ships as written.', file, message)
  }))
}
