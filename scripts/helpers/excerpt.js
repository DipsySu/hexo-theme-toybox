'use strict'

// Prose summaries without code: Hexo's own excerpting keeps highlight.js line
// numbers and code text ("123456789NSMutableArray").

const { excerptText, metaDescription } = require('../../lib/excerpt')

// Plain text for templates that escape their output.
hexo.extend.helper.register('toybox_excerpt_text', function (post, length) {
  return excerptText(post, length)
})

// The description option for open_graph (escaped, at most 200 characters).
hexo.extend.helper.register('toybox_meta_description', function (page) {
  return metaDescription(page || this.page, this.config)
})
