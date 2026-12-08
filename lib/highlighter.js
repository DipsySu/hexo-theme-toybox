'use strict'

// Which code highlighter Hexo renders with, for the code-block toolbar
// (head/config.pug) and the highlight stylesheets (scripts/events/stylus.js).
// Hexo 7+ always defines syntax_highlighter ('highlight.js' by default, '' or
// false for none) and ignores the highlight.enable / prismjs.enable switches
// that Hexo 5 and 6 read.
function resolveHighlighter (config) {
  const { syntax_highlighter: name, highlight, prismjs } = config || {}
  const legacy = name === undefined
  const highlightjs = legacy ? Boolean(highlight && highlight.enable) : name === 'highlight.js'
  const prism = legacy ? Boolean(prismjs && prismjs.enable) : name === 'prismjs'
  // The toolbar needs one name; an old config with both switches on keeps highlight.js.
  return { plugin: highlightjs ? 'highlightjs' : prism ? 'prismjs' : '', highlightjs, prismjs: prism }
}

module.exports = { resolveHighlighter }
