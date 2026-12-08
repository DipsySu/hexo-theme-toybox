/** Give article images the browser's native lazy loading. */

'use strict'

// One whole <img> tag, including quoted attributes that contain ">".
const IMAGE_TAG = /<img\b(?:"[^"]*"|'[^']*'|[^"'<>])*>/ig
// Images that already choose native loading, or opt out, are left as they are.
const OPT_OUT = /\s(?:loading\s*=|data-no-lazy(?=[\s=/>]))/i
// Only images with a real source: one that a script fills in later should load at once.
const HAS_SRC = /\ssrc\s*=/i
const HAS_DECODING = /\sdecoding\s*=/i

// The src stays in place, so images show even when no script runs; the browser
// defers the off-screen ones itself.
function lazyload (htmlContent) {
  return htmlContent.replace(IMAGE_TAG, tag => {
    // Match attribute names only, never text inside quoted values.
    const names = tag.replace(/"[^"]*"|'[^']*'/g, '""')
    if (OPT_OUT.test(names) || !HAS_SRC.test(names)) return tag
    const attributes = HAS_DECODING.test(names) ? ' loading="lazy"' : ' loading="lazy" decoding="async"'
    return tag.slice(0, 4) + attributes + tag.slice(4)
  })
}

hexo.extend.filter.register('after_render:html', function (data) {
  const config = hexo.theme.config.lazyload
  if (!config.enable) return
  if (config.field !== 'site') return
  return lazyload.call(this, data)
})

hexo.extend.filter.register('after_post_render', data => {
  const config = hexo.theme.config.lazyload
  if (!config.enable) return
  if (config.field !== 'post') return
  data.content = lazyload.call(this, data.content)
  return data
})
