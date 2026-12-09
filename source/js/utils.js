const btf = {
  // Runs func at most once per `wait` ms, with one trailing call after a burst.
  // Callers ignore `this` and arguments.
  throttle: (func, wait) => {
    let timeout = null
    let previous = 0
    return () => {
      const now = Date.now()
      const remaining = wait - (now - previous)
      if (remaining <= 0 || remaining > wait) {
        clearTimeout(timeout)
        timeout = null
        previous = now
        func()
      } else if (!timeout) {
        timeout = setTimeout(() => { previous = Date.now(); timeout = null; func() }, remaining)
      }
    }
  },

  // How long ago `d` was ("3 days ago") in the reader's language. Null for invalid dates and for
  // anything more than 12 months old: the caller then keeps the date the server rendered in the
  // site's time zone (a UTC date would show posts made before 08:00 in UTC+8 a day early).
  diffDate: d => {
    const dateDiff = Date.now() - new Date(d).getTime()
    if (Number.isNaN(dateDiff)) return null
    const minute = 1000 * 60
    const hour = minute * 60
    const day = hour * 24
    const month = day * 30
    if (dateDiff / month > 12) return null

    // The runtime dictionaries follow the language picker; the server-language
    // suffixes in GLOBAL_CONFIG are the fallback when toybox-settings.js is missing.
    const t = window.ToyboxSettings && window.ToyboxSettings.t
    const suffix = GLOBAL_CONFIG.dateSuffix || {}
    const units = [
      [month, 'date.month', 'date.months', 'month'],
      [day, 'date.day', 'date.days', 'day'],
      [hour, 'date.hour', 'date.hours', 'hour'],
      [minute, 'date.minute', 'date.minutes', 'min']
    ]
    for (const [size, one, many, legacy] of units) {
      const count = Math.floor(dateDiff / size)
      if (count >= 1) return t ? t(count === 1 ? one : many, { count }) : `${count} ${suffix[legacy]}`
    }
    return t ? t('date.justNow') : suffix.just
  },

  // The <time datetime> stamps under root follow the language picker: every labelled stamp's tooltip
  // takes the current language's label, and with post_meta date_format 'relative' the text says how
  // long ago it was. Safe to call repeatedly: main.js runs it on load and on toybox:locale-change, the
  // home page after swapping in a page of cards.
  relativeDate: (root = document) => {
    if (!root || !root.querySelectorAll) return
    const settings = window.ToyboxSettings
    if (settings) {
      root.querySelectorAll('time[datetime][title]').forEach(item => {
        const label = item.previousElementSibling
        const key = label && label.dataset && label.dataset.toyboxI18n
        if (!key) return
        if (item.toyboxStamp === undefined) {
          // First visit: the stamp after the label in the server-rendered title (null if no dictionary has that label).
          const title = item.getAttribute('title')
          const prefix = Object.values(settings.dictionaries || {}).map(dictionary => dictionary[key]).find(text => text && title.startsWith(text + ' '))
          item.toyboxStamp = prefix ? title.slice(prefix.length + 1) : null
        }
        const next = item.toyboxStamp === null ? null : settings.t(key) + ' ' + item.toyboxStamp
        if (next && item.getAttribute('title') !== next) item.setAttribute('title', next)
      })
    }
    const config = GLOBAL_CONFIG.relativeDate || {}
    const selector = [config.post && '#post-meta time[datetime]', config.homepage && '#recent-posts time[datetime]'].filter(Boolean).join(', ')
    if (!selector) return
    root.querySelectorAll(selector).forEach(item => {
      // diffDate gives up after a year: the server-rendered date then stays.
      if (item.toyboxDate === undefined) item.toyboxDate = item.textContent
      const text = btf.diffDate(item.getAttribute('datetime')) || item.toyboxDate
      if (item.textContent !== text) item.textContent = text
    })
    // Idle desktop cartridges show an aria-hidden date at their lower edge. It mirrors
    // the already-rendered stamp, so relative dates and locale changes stay identical
    // without another date formatter or an observer.
    if (!root.querySelector) return
    root.querySelectorAll('.toybox-hand-date').forEach(anchor => {
      const stamp = anchor.parentElement && anchor.parentElement.querySelector('.post-meta-date')
      if (!stamp) return
      const text = Array.prototype.map.call(stamp.querySelectorAll('time'), item => item.textContent).join(' | ')
      if (anchor.textContent !== text) anchor.textContent = text
    })
  },

  // Keeps the paragraph being read in place across a layout switch. Browser scroll
  // anchoring is paused meanwhile so the two corrections do not add up.
  preserveReadingPosition: change => {
    const article = document.getElementById('article-container')
    if (!article) return change()
    const blocks = Array.from(article.querySelectorAll('p, h1, h2, h3, h4, h5, h6, pre, img'))
    const anchor = blocks.find(node => {
      const rect = node.getBoundingClientRect()
      return rect.top >= 180 && rect.top < window.innerHeight
    }) || blocks.find(node => node.getBoundingClientRect().bottom > 180)
    const top = anchor && anchor.getBoundingClientRect().top
    document.body.style.overflowAnchor = 'none'
    change()
    if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - top)
    window.requestAnimationFrame(() => { document.body.style.overflowAnchor = '' })
  },

  // Scripted scrolling jumps instead of gliding when the reader asks for reduced motion.
  scrollBehavior: () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',

  // Scrolls the window to `pos`, less the pinned bar; it jumps under reduced motion.
  scrollToDest: (pos, time = 500) => {
    const currentPos = window.pageYOffset
    const isNavFixed = document.getElementById('page-header').classList.contains('fixed')
    if (currentPos > pos || isNavFixed) pos = pos - 70
    pos = Math.max(0, pos)

    if (btf.scrollBehavior() === 'auto') {
      window.scrollTo(0, pos)
      return
    }

    if ('scrollBehavior' in document.documentElement.style) {
      window.scrollTo({
        top: pos,
        behavior: 'smooth'
      })
      return
    }

    let start = null
    pos = +pos
    window.requestAnimationFrame(function step (currentTime) {
      start = !start ? currentTime : start
      const progress = currentTime - start
      if (currentPos < pos) {
        window.scrollTo(0, ((pos - currentPos) * progress / time) + currentPos)
      } else {
        window.scrollTo(0, currentPos - ((currentPos - pos) * progress / time))
      }
      if (progress < time) {
        window.requestAnimationFrame(step)
      } else {
        window.scrollTo(0, pos)
      }
    })
  },

  /**
   * @param {*} selector
   * @param {*} eleType the type of create element
   * @param {*} options object key: value
   */
  wrap: (selector, eleType, options) => {
    const createEle = document.createElement(eleType)
    for (const [key, value] of Object.entries(options)) {
      createEle.setAttribute(key, value)
    }
    selector.parentNode.insertBefore(createEle, selector)
    createEle.appendChild(selector)
  },

  isHidden: ele => ele.offsetHeight === 0 && ele.offsetWidth === 0,

  getEleTop: ele => {
    let actualTop = ele.offsetTop
    let current = ele.offsetParent

    while (current !== null) {
      actualTop += current.offsetTop
      current = current.offsetParent
    }

    return actualTop
  },

  /**
   * Load a third-party script or stylesheet on demand, once per URL.
   * The promise rejects instead of throwing when the file cannot be fetched,
   * and a failed URL is forgotten so a later call can retry it.
   */
  loadScript: url => btf.loadAsset(url, () => {
    const script = document.createElement('script')
    script.src = url
    script.async = true
    return script
  }),

  loadCSS: url => btf.loadAsset(url, () => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = url
    return link
  }),

  loadAsset: (url, create) => {
    if (!btf.assets.has(url)) {
      btf.assets.set(url, new Promise((resolve, reject) => {
        const ele = create()
        ele.onload = () => resolve()
        ele.onerror = () => {
          btf.assets.delete(url)
          ele.remove()
          reject(new Error(`Failed to load ${url}`))
        }
        document.head.appendChild(ele)
      }))
    }
    return btf.assets.get(url)
  },

  assets: new Map(),

  /**
   * Article images open in Fancybox, fetched from the CDN only once a reader
   * shows intent: pointing at, focusing or touching a wrapped image warms it up,
   * and a click that arrives while it loads is held, shown as busy, and replayed.
   * If it fails or takes longer than 8 s, the click opens the full-size image
   * instead, and after such a stall later clicks open their images at once.
   */
  loadLightbox: ele => {
    const source = GLOBAL_CONFIG.lightbox
    if (!source || !ele.length) return

    ele.forEach(i => {
      if (i.parentNode.tagName !== 'A') {
        // data-lazy-src only appears in pages cached from before native lazy loading.
        const dataSrc = i.dataset.lazySrc || i.src
        const dataCaption = i.title || i.alt || ''
        btf.wrap(i, 'a', { href: dataSrc, 'data-fancybox': 'gallery', 'data-caption': dataCaption, 'data-thumb': dataSrc })
      }
    })

    if (btf.lightboxListening) return
    btf.lightboxListening = true

    const imageLink = e => e.target && e.target.closest && e.target.closest('a[data-fancybox]')
    const intents = ['pointerover', 'focusin', 'touchstart']
    // One warm-up per page: after a failure only clicks retry, so a blocked CDN
    // is not hit again on every hover.
    const warm = e => {
      if (!imageLink(e)) return
      intents.forEach(type => document.removeEventListener(type, warm, true))
      btf.ensureLightbox().catch(() => {})
    }
    intents.forEach(type => document.addEventListener(type, warm, { capture: true, passive: true }))

    let held = null
    let timer = null
    const release = () => {
      clearTimeout(timer)
      if (held) {
        held.classList.remove('is-loading')
        held.removeAttribute('aria-busy')
      }
      held = null
    }
    document.addEventListener('click', e => {
      const link = imageLink(e)
      if (!link || btf.lightboxBound || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      // One stall is enough: the browser opens later images while Fancybox keeps loading.
      if (btf.lightboxStalled) return
      e.preventDefault()
      // Only the latest click is held; it looks busy (toybox-theme.css) until it opens.
      release()
      held = link
      link.classList.add('is-loading')
      link.setAttribute('aria-busy', 'true')
      const settle = open => {
        if (held !== link) return
        release()
        open()
      }
      const openImage = () => window.location.assign(link.href)
      timer = setTimeout(() => {
        btf.lightboxStalled = true
        settle(openImage)
      }, 8000)
      btf.ensureLightbox().then(() => settle(() => link.click()), () => settle(openImage))
    }, true)
  },

  // Fetches and binds Fancybox once; a failed attempt is forgotten so the next click can retry.
  ensureLightbox: () => {
    if (btf.lightboxReady) return btf.lightboxReady
    const source = GLOBAL_CONFIG.lightbox
    btf.lightboxReady = Promise.all([btf.loadCSS(source.css), btf.loadScript(source.js)]).then(() => {
      Fancybox.bind('[data-fancybox]', {
        Hash: false,
        Thumbs: {
          showOnStart: false
        },
        Images: {
          Panzoom: {
            maxScale: 4
          }
        },
        Carousel: {
          transition: 'slide'
        },
        Toolbar: {
          display: {
            left: ['infobar'],
            middle: [
              'zoomIn',
              'zoomOut',
              'toggle1to1',
              'rotateCCW',
              'rotateCW',
              'flipX',
              'flipY'
            ],
            right: ['slideshow', 'thumbs', 'close']
          }
        }
      })
      btf.lightboxBound = true
    })
    btf.lightboxReady.catch(() => { btf.lightboxReady = null })
    return btf.lightboxReady
  },

  updateAnchor: (anchor) => {
    if (anchor !== window.location.hash) {
      if (!anchor) anchor = location.pathname
      const title = GLOBAL_CONFIG_SITE.title
      window.history.replaceState({
        url: location.href,
        title
      }, title, anchor)
    }
  },

  getScrollPercent: (currentTop, ele) => {
    const winHeight = document.documentElement.clientHeight
    const travel = ele.clientHeight > winHeight ? ele.clientHeight - winHeight : document.documentElement.scrollHeight - winHeight
    return Math.min(100, Math.max(0, Math.round((currentTop - ele.offsetTop) / travel * 100)))
  }
}
