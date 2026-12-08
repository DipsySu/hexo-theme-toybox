/** Mark Toybox posts that need fallback cover artwork. */

'use strict'

const { posix } = require('node:path')
const { IMAGE, fallbackCovers, pickCover } = require('../../lib/covers')

// Where a bare file name in front matter is served from: a post's asset folder
// is its permalink without .html (as Hexo's PostAsset builds it), a page's
// files sit in the page's own directory.
function assetBase (data) {
  const path = data.path || ''
  return /^_(?:posts|drafts)[/\\]/.test(data.source || '') ? path.replace(/\.html?$/, '') : path.replace(/[^/]*\.html?$/, '')
}

// The toybox_cover helper chooses the artwork every template and social
// preview shows. This filter only marks the post and stores a stable
// provisional cover, so code reading page.cover still sees an image.
hexo.extend.filter.register('before_post_render', function (data) {
  let coverVal = data.cover

  // Hexo can reuse the same post model across incremental renders. A cover
  // assigned by this filter must stay a fallback on the next pass instead of
  // being mistaken for an author-supplied cover.
  if (data.toybox_cover_source === 'fallback') {
    coverVal = undefined
    data.cover = undefined
    delete data.cover_type
  }

  data.toybox_cover_source = coverVal === false ? 'disabled' : coverVal ? 'explicit' : 'none'

  // Add path to top_img and cover if post_asset_folder is enabled
  if (hexo.config.post_asset_folder) {
    const base = assetBase(data)
    const topImg = data.top_img
    if (topImg && topImg.indexOf('/') === -1 && IMAGE.test(topImg)) data.top_img = posix.join(base, topImg)
    if (coverVal && coverVal.indexOf('/') === -1 && IMAGE.test(coverVal)) {
      data.cover = posix.join(base, coverVal)
      coverVal = data.cover
    }
  }

  if (coverVal === false) return data

  if (!coverVal) {
    const identity = data.path || data.slug || data.source || data.title || ''
    const fallbackCover = pickCover(fallbackCovers(hexo.theme.config), identity) || false
    data.cover = fallbackCover
    coverVal = fallbackCover
    data.toybox_cover_source = fallbackCover ? 'fallback' : 'none'
  }

  if (coverVal && (coverVal.indexOf('//') !== -1 || IMAGE.test(coverVal))) data.cover_type = 'img'

  return data
})
