;(function () {
  'use strict'

  // Local "Continue Reading" save: one in-progress article per Hexo root,
  // stored only in this browser and restored only from the resume link.
  if (window.ToyboxSave) return

  var VERSION = 1
  var COMPLETE_PROGRESS = 98
  // The one save slot moves to another article only once that one is really
  // being read, not after a glance.
  var REPLACE_PROGRESS = 5
  var WRITE_DELAY = 1000
  var RESTORE_WAIT = 1500
  // After the jump, late images keep moving the saved spot: follow them until
  // the layout has been quiet this long, or the limit passes.
  var SETTLE_QUIET = 1000
  var SETTLE_LIMIT = 3000
  var BLOCK_LIMIT = 100000
  var COMPLETION_TTL = 30 * 60 * 1000
  var TEXT_LIMIT = 160
  var RESUME_HASH = '#toybox-resume'
  var IMAGE_PATH = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i
  var CONTROL_CHARS = /[\u0000-\u001f\u007f]/
  var INTERRUPT_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown']
  // Keys that move the page or focus; others (shortcuts, typing) keep the restore.
  var NAVIGATION_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar', 'Tab', 'Enter']

  var reading = null
  var pending = null
  var writeTimer = 0

  function siteRoot() {
    var root = String(window.GLOBAL_CONFIG && window.GLOBAL_CONFIG.root || '/')
    if (root.charAt(0) !== '/') root = '/' + root
    return root.replace(/\/?$/, '/')
  }

  function saveKey() {
    return 'toyboxResume:v1:' + siteRoot()
  }

  function completionKey() {
    return 'toyboxResumeClear:v1:' + siteRoot()
  }

  function normPath(path) {
    path = String(path || '').replace(/index\.html?$/i, '')
    if (path.length > 1) path = path.replace(/\/+$/, '')
    return path || '/'
  }

  function cleanText(value) {
    return String(value || '').replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim().slice(0, TEXT_LIMIT)
  }

  function isNumberBetween(value, min, max) {
    return typeof value === 'number' && isFinite(value) && value >= min && value <= max
  }

  function isIntegerBetween(value, min, max) {
    return isNumberBetween(value, min, max) && Math.floor(value) === value
  }

  function validAnchor(id) {
    return typeof id === 'string' && id.length > 0 && id.length <= 200 && !CONTROL_CHARS.test(id)
  }

  // Only root-relative URLs inside the Hexo root are accepted; absolute,
  // protocol-relative and scriptable values never reach the page.
  function siteUrl(raw) {
    if (typeof raw !== 'string' || !raw || raw.length > 2048 || CONTROL_CHARS.test(raw)) return null
    if (raw.charAt(0) !== '/' || /^\/[\/\\]/.test(raw) || raw.indexOf('\\') !== -1) return null
    try {
      var url = new URL(raw, window.location.origin)
      var decoded = decodeURIComponent(url.pathname)
      if (CONTROL_CHARS.test(decoded) || decoded.indexOf('\\') !== -1 || /(?:^|\/)\.\.?(?:\/|$)/.test(decoded)) return null
      return url.origin === window.location.origin && url.pathname.indexOf(siteRoot()) === 0 ? url : null
    } catch (error) {
      return null
    }
  }

  function postPath(raw) {
    var url = siteUrl(raw)
    if (!url || normPath(url.pathname) === normPath(siteRoot())) return ''
    return url.pathname
  }

  function coverPath(raw) {
    if (typeof raw !== 'string') return ''
    if (/^https?:\/\//i.test(raw)) {
      try {
        var absolute = new URL(raw)
        if (absolute.origin !== window.location.origin) return ''
        raw = absolute.pathname + absolute.search
      } catch (error) {
        return ''
      }
    }
    var url = siteUrl(raw)
    return url && IMAGE_PATH.test(url.pathname) ? url.pathname + url.search : ''
  }

  // `nested` validates a `previous` record, which has none of its own.
  function validRecord(value, nested) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== VERSION) return null
    var path = postPath(value.path)
    var title = typeof value.title === 'string' ? cleanText(value.title) : ''
    if (!path || !title || !isNumberBetween(value.progress, 1, COMPLETE_PROGRESS - 1)) return null
    if (!isNumberBetween(value.updatedAt, 1, 8640000000000000)) return null

    var record = {
      version: VERSION,
      path: path,
      title: title,
      progress: Math.min(COMPLETE_PROGRESS - 1, Math.round(value.progress)),
      updatedAt: value.updatedAt
    }
    if (value.cover !== undefined) {
      record.cover = coverPath(value.cover)
      if (!record.cover) return null
    }
    if (value.anchorId !== undefined) {
      if (!validAnchor(value.anchorId) || !isNumberBetween(value.anchorRatio, 0, 1)) return null
      record.anchorId = value.anchorId
      record.anchorRatio = value.anchorRatio
    }
    if (value.blockIndex !== undefined) {
      if (!isIntegerBetween(value.blockCount, 1, BLOCK_LIMIT) || !isIntegerBetween(value.blockIndex, 0, value.blockCount - 1) || !isNumberBetween(value.blockRatio, 0, 1)) return null
      record.blockIndex = value.blockIndex
      record.blockRatio = value.blockRatio
      record.blockCount = value.blockCount
    }
    // The save this one replaced, handed back when this article is finished.
    if (value.previous !== undefined) {
      var previous = nested ? null : validRecord(value.previous, true)
      if (!previous || normPath(previous.path) === normPath(path)) return null
      record.previous = previous
    }
    return record
  }

  function readSave() {
    try {
      var raw = window.localStorage.getItem(saveKey())
      return raw ? validRecord(JSON.parse(raw)) : null
    } catch (error) {
      return null
    }
  }

  // Stores the record, or removes the save when called without one.
  function writeSave(record) {
    try {
      if (record) window.localStorage.setItem(saveKey(), JSON.stringify(record))
      else window.localStorage.removeItem(saveKey())
    } catch (error) {}
  }

  function emit(type, detail) {
    try {
      document.dispatchEvent(new window.CustomEvent(type, { detail: detail }))
    } catch (error) {}
  }

  function readingLine() {
    return (window.innerHeight || 0) * 0.28
  }

  function headingsOf(article) {
    return Array.prototype.slice.call(article.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]'))
  }

  // Position is stored as heading + fraction of that section so it survives
  // font, viewport and image layout changes better than a pixel offset; the
  // block anchor below is preferred where it is finer (restoreTop).
  function sectionPosition(article) {
    var line = readingLine()
    var headings = headingsOf(article)
    var current = -1
    for (var index = 0; index < headings.length; index++) {
      if (headings[index].getBoundingClientRect().top > line) break
      current = index
    }
    if (current < 0 || !validAnchor(headings[current].id)) return null

    var top = headings[current].getBoundingClientRect().top
    var end = current + 1 < headings.length
      ? headings[current + 1].getBoundingClientRect().top
      : article.getBoundingClientRect().bottom
    var span = end - top
    var ratio = span > 0 ? Math.max(0, Math.min(1, (line - top) / span)) : 0
    return { anchorId: headings[current].id, anchorRatio: Math.round(ratio * 10000) / 10000 }
  }

  function blocksOf(article) {
    return article.children ? Array.prototype.slice.call(article.children) : []
  }

  // Hidden blocks (display: none) report an empty box.
  function shown(box) {
    return box.width > 0 || box.height > 0
  }

  // The top-level block (paragraph, figure, code...) under the reading line
  // and the fraction of it above the line. Unlike a heading section, a block
  // keeps its meaning while images elsewhere in the article are still loading.
  function blockPosition(article) {
    var line = readingLine()
    var blocks = blocksOf(article)
    var current = -1
    var box = null
    for (var index = 0; index < blocks.length; index++) {
      var next = blocks[index].getBoundingClientRect()
      if (!shown(next)) continue
      if (next.top > line) break
      current = index
      box = next
    }
    if (current < 0) return null
    var ratio = box.height > 0 ? Math.max(0, Math.min(1, (line - box.top) / box.height)) : 0
    return { blockIndex: current, blockRatio: Math.round(ratio * 10000) / 10000, blockCount: blocks.length }
  }

  // The saved heading's section in viewport coordinates, while that heading
  // is still in the article.
  function savedSection(article, saved) {
    if (!saved.anchorId) return null
    var headings = headingsOf(article)
    for (var index = 0; index < headings.length; index++) {
      if (headings[index].id !== saved.anchorId) continue
      var top = headings[index].getBoundingClientRect().top
      var end = index + 1 < headings.length
        ? headings[index + 1].getBoundingClientRect().top
        : article.getBoundingClientRect().bottom
      return { top: top, end: Math.max(top, end) }
    }
    return null
  }

  // With a pixel of slack for sub-pixel layout.
  function within(box, section) {
    return box.top >= section.top - 1 && box.top + box.height <= section.end + 1
  }

  function restoreTop(article, saved) {
    var scrollY = window.pageYOffset || window.scrollY || 0
    var line = readingLine()
    var section = savedSection(article, saved)
    // The block anchor holds only while the article has the same blocks, and
    // is the finer one only inside the saved section: a block that wraps
    // headings (raw HTML, a tag plugin container) is coarser than the section.
    if (saved.blockIndex !== undefined) {
      var blocks = blocksOf(article)
      var box = blocks.length === saved.blockCount ? blocks[saved.blockIndex].getBoundingClientRect() : null
      if (box && shown(box) && (!section || within(box, section))) return scrollY + box.top + box.height * saved.blockRatio - line
    }
    if (section) return scrollY + section.top + (section.end - section.top) * saved.anchorRatio - line

    // Inverse of the reading meter formula in pixel-anim-toggle.js.
    var rect = article.getBoundingClientRect()
    var travel = Math.max(1, article.scrollHeight - (window.innerHeight || 0) * 0.55)
    return scrollY + rect.top - line + travel * saved.progress / 100
  }

  function articleTitle() {
    var heading = document.querySelector('#post-info h1')
    return heading ? cleanText(heading.textContent) : ''
  }

  // Sources are resolved the way the browser loaded them, so relative ones
  // (relative_link) are saved as paths the homepage can use; data-lazy-src
  // still covers markup from before native lazy loading.
  function articleCover() {
    var image = document.querySelector('#post-info .pixel-article-sleeve-art')
    var raw = image ? image.getAttribute('data-lazy-src') || image.getAttribute('src') : ''
    if (!raw) return ''
    try {
      return coverPath(new URL(raw, document.baseURI || window.location.href).href)
    } catch (error) {
      return ''
    }
  }

  function flush() {
    if (writeTimer) window.clearTimeout(writeTimer)
    writeTimer = 0
    var next = pending
    pending = null
    if (!next) return

    var state = next.state
    var current = readSave()
    var replacing = Boolean(current) && normPath(current.path) !== normPath(state.path)
    if (replacing && next.progress < REPLACE_PROGRESS) return
    var record = { version: VERSION, path: state.path, title: state.title, progress: next.progress, updatedAt: Date.now() }
    if (state.cover) record.cover = state.cover
    var connected = state.article.isConnected !== false
    var section = connected ? sectionPosition(state.article) : null
    if (section) {
      record.anchorId = section.anchorId
      record.anchorRatio = section.anchorRatio
    }
    var block = connected ? blockPosition(state.article) : null
    if (block) {
      record.blockIndex = block.blockIndex
      record.blockRatio = block.blockRatio
      record.blockCount = block.blockCount
    }
    // The replaced save rides along in the slot (one level deep), not in this
    // page, so that every tab and later visit hands back the same one.
    var previous = replacing ? current : current && current.previous
    if (previous) {
      delete previous.previous
      record.previous = previous
    }
    record = validRecord(record)
    if (record) writeSave(record)
  }

  function clearMarker() {
    if (window.location.hash !== RESUME_HASH) return
    try {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    } catch (error) {}
  }

  // One restore per explicit resume link: wait for fonts (bounded) and jump,
  // then follow the saved spot while late images resize the page, until the
  // layout has been quiet for SETTLE_QUIET, SETTLE_LIMIT passes or the reader
  // takes over. trackProgress ignores progress until then. Without
  // ResizeObserver it jumps once.
  function restore(state) {
    var saved = readSave()
    if (!saved || normPath(saved.path) !== normPath(state.path)) {
      clearMarker()
      return
    }

    var done = false
    var started = false
    var jumped = false
    var frame = 0
    var observer = null
    var waitTimer = 0
    var quietTimer = 0
    var limitTimer = 0
    state.restoring = true

    function finish() {
      if (done) return
      done = true
      window.clearTimeout(waitTimer)
      window.clearTimeout(quietTimer)
      window.clearTimeout(limitTimer)
      if (frame) window.cancelAnimationFrame(frame)
      if (observer) observer.disconnect()
      INTERRUPT_EVENTS.forEach(function (type) {
        window.removeEventListener(type, interrupt, true)
      })
      state.restoring = false
      state.cancelRestore = null
      clearMarker()
    }

    function interrupt(event) {
      if (event && event.type === 'keydown' && NAVIGATION_KEYS.indexOf(event.key) === -1) return
      finish()
    }

    function apply() {
      frame = 0
      if (done) return
      // The reader left the article, or followed another link before the jump.
      // The marker goes with the jump: scripts may rewrite the hash afterwards
      // (anchor.auto_update) without the reader doing anything.
      if (reading !== state || state.article.isConnected === false || normPath(window.location.pathname) !== normPath(state.path) || (!jumped && window.location.hash !== RESUME_HASH)) return finish()
      var top = restoreTop(state.article, saved)
      if (isFinite(top)) window.scrollTo({ top: Math.max(0, Math.round(top)), left: 0, behavior: 'auto' })
      if (!jumped) {
        jumped = true
        clearMarker()
        // The limit runs from the jump: a hidden page keeps running timers
        // but no frames, so an earlier limit could end the restore unseen.
        if (observer) limitTimer = window.setTimeout(finish, SETTLE_LIMIT)
      }
      if (!observer) return finish()
      window.clearTimeout(quietTimer)
      quietTimer = window.setTimeout(finish, SETTLE_QUIET)
    }

    function schedule() {
      if (started && !done && !frame) frame = window.requestAnimationFrame(apply)
    }

    // Images loading in or above the article resize it, or the page around it.
    function follow() {
      if (typeof window.ResizeObserver !== 'function') return
      try {
        observer = new window.ResizeObserver(schedule)
        observer.observe(state.article)
        if (document.body) observer.observe(document.body)
      } catch (error) {
        observer = null
      }
    }

    function layoutReady() {
      if (started || done) return
      started = true
      follow()
      schedule()
    }

    INTERRUPT_EVENTS.forEach(function (type) {
      window.addEventListener(type, interrupt, { capture: true, passive: true })
    })
    state.cancelRestore = finish
    waitTimer = window.setTimeout(layoutReady, RESTORE_WAIT)
    var fonts = document.fonts && document.fonts.ready
    if (fonts && typeof fonts.then === 'function') fonts.then(layoutReady, layoutReady)
    else layoutReady()
  }

  function beginReading(article, path) {
    flush()
    if (reading && reading.cancelRestore) reading.cancelRestore()
    reading = {
      article: article,
      path: path,
      title: articleTitle(),
      cover: articleCover(),
      restoring: false,
      completed: false,
      cancelRestore: null
    }
    if (window.location.hash === RESUME_HASH) restore(reading)
  }

  function complete(state) {
    if (state.completed) return
    state.completed = true
    if (pending && pending.state === state) pending = null
    // A finished article leaves the slot: its save gives way to the save it
    // replaced, and a save that replaced it no longer hands it back.
    var saved = readSave()
    if (saved && normPath(saved.path) === normPath(state.path)) {
      writeSave(saved.previous)
    } else if (saved && saved.previous && normPath(saved.previous.path) === normPath(state.path)) {
      delete saved.previous
      writeSave(saved)
    }
    try {
      window.sessionStorage.setItem(completionKey(), JSON.stringify({ path: state.path, at: Date.now() }))
    } catch (error) {}
    emit('toybox:reading-complete', { path: state.path, title: state.title, returned: false })
  }

  function trackProgress(detail) {
    if (!detail || !detail.article) return
    var path = postPath(window.location.pathname)
    if (!path || (detail.path && normPath(detail.path) !== normPath(path))) return
    if (!reading || reading.article !== detail.article || reading.path !== path) beginReading(detail.article, path)

    var progress = Number(detail.progress)
    if (!isFinite(progress) || reading.restoring) return
    progress = Math.max(0, Math.min(100, Math.round(progress)))
    if (progress >= COMPLETE_PROGRESS) {
      complete(reading)
      return
    }
    // 0% never replaces an existing save, and a finished article is not
    // resurrected when the reader scrolls back up.
    if (progress < 1 || reading.completed) return
    pending = { state: reading, progress: progress }
    if (!writeTimer) writeTimer = window.setTimeout(flush, WRITE_DELAY)
  }

  function update(detail) {
    try {
      trackProgress(detail)
    } catch (error) {}
  }

  function takeCompletion() {
    var raw = null
    try {
      raw = window.sessionStorage.getItem(completionKey())
      if (raw === null) return null
      window.sessionStorage.removeItem(completionKey())
      var value = JSON.parse(raw)
      var path = value && postPath(value.path)
      var now = Date.now()
      if (!path || !isNumberBetween(value.at, now - COMPLETION_TTL, now + 60000)) return null
      return { path: path }
    } catch (error) {
      return null
    }
  }

  function setText(el, text) {
    if (el) el.textContent = text
  }

  function renderCover(image, cover) {
    if (!image) return
    function hide() {
      image.hidden = true
      image.removeAttribute('src')
    }
    if (!cover) return hide()
    if (!image.dataset.toyboxResumeBound) {
      image.dataset.toyboxResumeBound = '1'
      image.addEventListener('error', hide)
    }
    if (image.getAttribute('src') !== cover) image.setAttribute('src', cover)
    image.hidden = false
  }

  function focusHomeHeading() {
    var heading = document.getElementById('toybox-recent-title')
    if (!heading) return
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1')
    heading.focus({ preventScroll: true })
  }

  function bindClear(mount) {
    var button = mount.querySelector('.toybox-resume-clear')
    if (!button || button.dataset.toyboxResumeBound) return
    button.dataset.toyboxResumeBound = '1'
    button.addEventListener('click', function (event) {
      if (event && event.preventDefault) event.preventDefault()
      writeSave(null)
      mount.hidden = true
      focusHomeHeading()
    })
  }

  function renderResume(mount) {
    if (!mount) return
    bindClear(mount)
    var record = readSave()
    var link = mount.querySelector('.toybox-resume-link')
    if (!record || !link) {
      mount.hidden = true
      return
    }

    var params = { title: record.title, progress: record.progress }
    link.setAttribute('href', record.path + RESUME_HASH)
    if (window.ToyboxSettings) window.ToyboxSettings.bind(link, 'home.resumeTitle', params, 'aria-label')
    else link.setAttribute('aria-label', record.title + ' · ' + record.progress + '%')
    setText(mount.querySelector('.toybox-resume-title'), record.title)
    setText(mount.querySelector('.toybox-resume-value'), record.progress + '%')
    var fill = mount.querySelector('.toybox-resume-fill')
    if (fill) fill.style.width = record.progress + '%'
    mount.style.setProperty('--resume-progress', record.progress + '%')
    renderCover(mount.querySelector('.toybox-resume-cover'), record.cover)
    mount.hidden = false
  }

  function homeMount() {
    var posts = document.getElementById('recent-posts')
    return posts ? posts.querySelector('.toybox-resume') : null
  }

  function refresh() {
    try {
      var mount = homeMount()
      if (!mount) return
      renderResume(mount)
      var completed = takeCompletion()
      if (completed) emit('toybox:reading-complete', { path: completed.path, returned: true })
    } catch (error) {}
  }

  window.addEventListener('pagehide', function () {
    flush()
    if (reading && reading.cancelRestore) reading.cancelRestore()
  })
  window.addEventListener('pageshow', refresh)
  window.addEventListener('storage', function (event) {
    if (event.key !== null && event.key !== saveKey()) return
    try {
      renderResume(homeMount())
    } catch (error) {}
  })
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) flush()
  })

  window.ToyboxSave = {
    update: update,
    refresh: refresh
  }
})()
