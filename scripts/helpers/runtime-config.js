'use strict'

// Site settings the inline GLOBAL_CONFIG (head/config.pug) derives from more
// than one config key.

const { resolveHighlighter } = require('../../lib/highlighter')

hexo.extend.helper.register('toybox_highlighter', function () {
  return resolveHighlighter(this.config)
})
