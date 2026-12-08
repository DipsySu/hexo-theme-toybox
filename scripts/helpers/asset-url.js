'use strict'

// Version local theme assets by content so unchanged files keep their URL
// (and browser cache) across deploys:
// - a file in the site source, else the theme source: md5 of its bytes;
// - a stylesheet rendered from a theme Stylus entry (index.css,
//   toybox-home.css): md5 of the rendered CSS, so the URL always names the
//   bytes that are served;
// - anything else: one per-build value.

const { Buffer } = require('node:buffer')
const { createHash, randomBytes } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { URLSearchParams } = require('node:url')

const EXTERNAL = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i
const LENGTH = 10

// Memoized per generate, so `hexo server` picks up edited files.
let revisions = new Map()
let rendered = new Map()
const siteStyles = new Map()
let buildRevision = randomBytes(LENGTH / 2).toString('hex')

hexo.extend.filter.register('before_generate', () => {
  revisions = new Map()
  rendered = new Map()
  siteStyles.clear()
  buildRevision = randomBytes(LENGTH / 2).toString('hex')
  return renderStylusEntries()
})

// A skipped site CSS file and its theme Stylus entry are competing Asset routes.
// Whichever Hexo registers last must serve the same site override.
hexo.extend.filter.register('after_render:css', (css, data) => {
  return data && siteStyles.has(data.path) ? siteStyles.get(data.path) : css
}, 1000)

function siteStylesheet (route) {
  const source = path.join(hexo.source_dir, route)
  const raw = readFile(source)
  if (!raw) return
  // A normal site stylesheet is a Page: its rendered content may differ from
  // the source (front matter, site filters). skip_render makes it a raw Asset.
  const page = hexo.model('Page').findOne({ source: route, path: route })
  if (page && typeof page.content === 'string') return page.content
  const id = path.relative(hexo.base_dir, source).split(path.sep).join('/')
  if (hexo.model('Asset').findById(id)) return raw
}

// Render each theme Stylus entry once up front and version it by its output.
// An incremental `hexo generate` only re-renders a Stylus route when the entry
// file itself changed, so a config or partial edit would otherwise leave the
// old CSS in public/ under a URL that promises the new one. Mark the source
// asset as modified so Hexo compares the rendered bytes with its output cache.
// Only Hexo's generator writes public/; list, server and API loads leave it alone.
async function renderStylusEntries () {
  if (!hexo.theme_dir || !hexo.render || typeof hexo.render.render !== 'function') return
  const directory = path.join(hexo.theme_dir, 'source', 'css')
  let names
  try {
    names = fs.readdirSync(directory).filter(name => name.endsWith('.styl') && !name.startsWith('_'))
  } catch {
    return
  }
  await Promise.all(names.map(async name => {
    const route = 'css/' + name.replace(/\.styl$/, '.css')
    const source = path.join(directory, name)
    let css = siteStylesheet(route)
    if (css !== undefined) {
      siteStyles.set(source, css)
    } else {
      try {
        css = await hexo.render.render({ path: source })
      } catch {
        return
      }
    }
    rendered.set(route, digest(hash => hash.update(css)))
    const published = readFile(path.join(hexo.public_dir, route))
    // Hexo force-writes missing destinations even when their cached hash is current.
    if (!published || published.equals(Buffer.from(css))) return

    // An interrupted previous write may leave the database ahead of public/.
    // Keep the cache entry for Hexo's route cleanup, but force its next write.
    const cached = hexo.model('Cache').findById('public/' + route)
    if (cached && cached.hash) {
      cached.hash = ''
      await cached.save()
    }
    const id = path.relative(hexo.base_dir, source).split(path.sep).join('/')
    const asset = hexo.model('Asset').findById(id)
    if (asset && !asset.modified) {
      asset.modified = true
      await asset.save()
    }
  }))
}

function digest (update) {
  const hash = createHash('md5')
  update(hash)
  return hash.digest('hex').slice(0, LENGTH)
}

function inside (base, relative) {
  const file = path.resolve(base, relative)
  return file.startsWith(path.resolve(base) + path.sep) ? file : ''
}

function readFile (file) {
  try {
    return fs.statSync(file).isFile() ? fs.readFileSync(file) : null
  } catch {
    return null
  }
}

function revisionFor (pathname) {
  if (!revisions.has(pathname)) {
    let relative = pathname.replace(/^\/+/, '')
    try { relative = decodeURI(relative) } catch {}
    const bases = [hexo.source_dir, hexo.theme_dir && path.join(hexo.theme_dir, 'source')].filter(Boolean)
    let revision = rendered.get(relative) || ''
    for (const base of revision ? [] : bases) {
      const content = relative && readFile(inside(base, relative))
      if (content) {
        revision = digest(hash => hash.update(content))
        break
      }
    }
    revisions.set(pathname, revision || buildRevision)
  }
  return revisions.get(pathname)
}

hexo.extend.helper.register('toybox_asset', function (asset) {
  const resolved = this.url_for(asset)
  if (EXTERNAL.test(resolved)) return resolved

  const [withoutHash, ...hashParts] = resolved.split('#')
  const [pathname, ...queryParts] = withoutHash.split('?')
  const query = new URLSearchParams(queryParts.join('?'))
  query.set('v', revisionFor(String(asset).split(/[?#]/)[0]))
  return pathname + '?' + query + (hashParts.length ? '#' + hashParts.join('#') : '')
})
