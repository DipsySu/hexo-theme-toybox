'use strict'

// Minifies the theme's own browser scripts (source/js) with a terser the site
// installed. Site scripts and *.min.js files pass through untouched, and a
// script terser cannot handle ships as written.

// Top-level names are kept: the classic scripts share globals (btf,
// GLOBAL_CONFIG, ToyboxSettings). /*! and @license comments are kept too.
const OPTIONS = { toplevel: false, format: { comments: 'some' } }

function createMinifier (terser, { themeDir, warn } = {}) {
  const cache = new Map()
  let warned = false

  return async function minifyThemeScript (code, data) {
    const file = (data && data.path) || ''
    const theme = typeof themeDir === 'function' ? themeDir() : themeDir
    if (!terser || typeof code !== 'string' || !theme || !file.startsWith(theme)) return code
    const relative = file.slice(theme.length)
    if (!/^source[\\/]js[\\/]/.test(relative) || /\.min\.js$/i.test(relative)) return code

    // `hexo server` renders a route again on every request.
    const cached = cache.get(file)
    if (cached && cached.code === code) return cached.result
    try {
      // terser 5 resolves the result; terser 4 returns it with an error field.
      const output = await terser.minify(code, OPTIONS)
      if (output && output.error) throw output.error
      if (!output || typeof output.code !== 'string') return code
      cache.set(file, { code, result: output.code })
      return output.code
    } catch (error) {
      if (!warned && warn) {
        warned = true
        warn(relative, error && error.message)
      }
      return code
    }
  }
}

module.exports = { createMinifier, OPTIONS }
