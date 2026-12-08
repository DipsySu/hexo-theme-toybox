/** Give article images the width and height the site lists for them. */

'use strict'

const { addImageSizes, sizeTable } = require('../../lib/image-size')

// Each problem in the list is reported once per process, not once per article.
const reported = new Set()
function warn (message) {
  if (reported.has(message)) return
  reported.add(message)
  if (hexo.log) hexo.log.warn(`image_size: ${message}`)
}

// Called by layout/includes/post/reader.pug each time an article page renders,
// with the list (source/_data/<image_size.data>.yml or .json) read from the
// Data model as it is then. Hexo re-renders pages on every generate and serve,
// but keeps each post's rendered content between runs, so sizes are never
// written into that content: a changed or removed entry shows on the next
// generate without hexo clean. Hexo does not publish the _data folder.
hexo.extend.helper.register('toybox_image_sizes', content => {
  const config = hexo.theme.config.image_size
  if (!config || !config.enable || typeof content !== 'string' || !/<img[\s/>]/i.test(content)) return content
  const entry = hexo.model('Data').findById(String(config.data || 'image_sizes'))
  return addImageSizes(content, sizeTable(entry ? entry.data : undefined, warn))
})
