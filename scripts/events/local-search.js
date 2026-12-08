'use strict'

// hexo-generator-searchdb defines config.search and writes the index; without
// it the search dialog has nothing to load.
let warned = false

hexo.extend.filter.register('before_generate', () => {
  const localSearch = hexo.theme && hexo.theme.config && hexo.theme.config.local_search
  if (warned || !localSearch || !localSearch.enable || localSearch.CDN || hexo.config.search) return
  warned = true
  hexo.log.warn('toybox: local_search is enabled but hexo-generator-searchdb is not installed. Run `npm install hexo-generator-searchdb`, or set local_search.enable: false.')
})
