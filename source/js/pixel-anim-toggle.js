;(function () {
  'use strict'

  var readingProgressTarget = null
  var readingProgressFrame = 0
  var readingProgressBound = false
  var readingProgressObserver = null
  var CLEARED_POSTS_KEY = 'toyboxClearedPosts:v1'
  var CLEARED_POSTS_LIMIT = 200
  var clearedPostsCache = null
  var clearedStorageBound = false
  var toyboxCarouselCleanup = null
  var toyboxHistoryBound = false
  var TOYBOX_PAGE_MOTION_KEY = 'toyboxPageMotion:v1'
  var ANIMATION_KEY = 'pixelAnim'
  // Holds the motion choice only while browser storage refuses writes.
  var animationPreference = null
  var GAMEPAD_KEYS_KEY = 'toybox-gamepad-keys'
  // Holds the A/B key choice only while browser storage refuses writes.
  var gamepadKeysPreference = null

  function rootPath(path) {
    var root = window.GLOBAL_CONFIG && window.GLOBAL_CONFIG.root || '/'
    return root.replace(/\/?$/, '/') + String(path || '').replace(/^\/+/, '')
  }

  // toybox-settings.js loads first and owns every label; without it labels stay empty.
  function toyboxText(key, params) {
    return window.ToyboxSettings ? window.ToyboxSettings.t(key, params) : key
  }

  function bindToyboxText(el, key, params, attribute) {
    return window.ToyboxSettings ? window.ToyboxSettings.bind(el, key, params, attribute) : el
  }

  // Milliseconds until el's CSS transitions (or animations) finish, read from its computed style, so a
  // timer waiting for them follows the motion tokens, the active skin and reduced motion. With `property`,
  // only that property's transition counts, unless el does not transition it at all.
  function motionTime(el, kind, property) {
    var style = el && window.getComputedStyle ? window.getComputedStyle(el) : null
    if (!style) return 0
    var durations = String(style[kind + 'Duration'] || '0s').split(',')
    var delays = String(style[kind + 'Delay'] || '0s').split(',')
    // The nth transition property runs for the nth duration and delay (shorter lists repeat).
    var names = property ? String(style.transitionProperty || 'all').split(',') : []
    var own = names.map(function(name, index) { name = name.trim(); return name === property || name === 'all' ? index : -1 })
      .filter(function(index) { return index >= 0 })
    var counted = own.length ? own : durations.map(function(duration, index) { return index })
    return counted.reduce(function(longest, index) {
      return Math.max(longest, cssTime(durations[index % durations.length]) + cssTime(delays[index % delays.length]))
    }, 0)
  }

  function cssTime(value) {
    var number = parseFloat(value) || 0
    return /ms\s*$/.test(value) ? number : number * 1000
  }

  // Colour and gradient thumbnails share the cover sizing rule in toybox-theme.css.
  function markCoverFallbacks() {
    document.querySelectorAll('.relatedPosts .cover, #pagination .cover').forEach(function(el) {
      if (el.tagName !== 'IMG') el.classList.add('pixel-cover-fallback')
    })
  }

  function getText(root, selector) {
    var el = root.querySelector(selector)
    return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''
  }

  function readClearedPosts() {
    if (clearedPostsCache !== null) return clearedPostsCache

    var posts = {}
    try {
      var raw = localStorage.getItem(CLEARED_POSTS_KEY)
      var parsed = raw ? JSON.parse(raw) : null
      if (parsed && parsed.posts && typeof parsed.posts === 'object' && !Array.isArray(parsed.posts)) {
        Object.keys(parsed.posts).forEach(function(path) {
          var timestamp = Number(parsed.posts[path])
          if (path && Number.isFinite(timestamp)) posts[normPath(path)] = timestamp
        })
      }
    } catch (e) {}

    clearedPostsCache = posts
    return clearedPostsCache
  }

  function internalPathForLink(link) {
    if (!link) return ''
    var raw = link.getAttribute('href')
    if (!raw || /^javascript:/i.test(raw)) return ''

    try {
      var url = new URL(raw, location.origin)
      return url.origin === location.origin ? normPath(url.pathname) : ''
    } catch (e) {
      return ''
    }
  }

  function isClearedPath(path) {
    return Boolean(path && readClearedPosts()[normPath(path)])
  }

  function markClearedPath(path) {
    path = normPath(path || '')
    if (!path || path === '/' || isClearedPath(path)) return false

    var next = Object.assign({}, readClearedPosts())
    next[path] = Date.now()

    var trimmed = {}
    Object.keys(next)
      .sort(function(a, b) { return next[b] - next[a] })
      .slice(0, CLEARED_POSTS_LIMIT)
      .forEach(function(key) { trimmed[key] = next[key] })

    try {
      localStorage.setItem(CLEARED_POSTS_KEY, JSON.stringify({ version: 1, posts: trimmed }))
      clearedPostsCache = trimmed
      return true
    } catch (e) {
      return false
    }
  }

  function syncClearedBadge(card, cleared) {
    if (!card) return
    card.classList.toggle('is-cleared', cleared)

    var badge = card.querySelector('.toybox-cleared-badge')
    var usesCartridgeShell = card.classList.contains('toybox-featured') || card.classList.contains('toybox-cartridge-card')
    if (cleared && usesCartridgeShell && !badge) {
      badge = document.createElement('span')
      badge.className = 'toybox-cleared-badge'
      bindToyboxText(badge, 'status.cleared')
      card.appendChild(badge)
    } else if ((!cleared || !usesCartridgeShell) && badge) {
      badge.remove()
    }
  }

  function applyClearedState() {
    var posts = readClearedPosts()

    document.querySelectorAll('.recent-post-item:not(.ads-wrap)').forEach(function(card) {
      var path = internalPathForLink(card.querySelector('.article-title'))
      syncClearedBadge(card, Boolean(path && posts[path]))
    })

    var post = document.querySelector('#body-wrap.post #post')
    var status = post && post.querySelector('.pixel-article-status')
    var currentCleared = Boolean(posts[normPath(location.pathname)])
    if (post) post.classList.toggle('is-cleared', currentCleared)
    if (status) {
      var chip = status.querySelector('.pixel-article-status-chip.is-cleared')
      if (currentCleared && !chip) {
        chip = document.createElement('span')
        chip.className = 'pixel-article-status-chip is-cleared'
        status.appendChild(chip)
        bindToyboxText(chip, 'status.cleared')
      } else if (!currentCleared && chip) {
        chip.remove()
      }
    }
  }

  function bindClearedStorage() {
    if (clearedStorageBound) return
    clearedStorageBound = true
    window.addEventListener('storage', function(event) {
      if (event.key !== CLEARED_POSTS_KEY) return
      clearedPostsCache = null
      applyClearedState()
    })
  }

  function setCartridgeCardMode(card, featured) {
    card.classList.toggle('toybox-featured', featured)
    card.classList.toggle('toybox-cartridge-card', !featured)
    if (featured) card.setAttribute('aria-current', 'true')
    else card.removeAttribute('aria-current')
  }

  // Each page has fixed card numbers and titles. Settings re-translates these bindings on language changes.
  function bindCartridgeLabels(card, totalCards) {
    bindToyboxText(card, 'home.articlePosition', { current: card.dataset.toyboxNumber, total: totalCards }, 'aria-label')
    var title = getText(card, '.article-title')
    card.querySelectorAll('.toybox-open-button, .toybox-card-arrow').forEach(function(link) {
      bindToyboxText(link, 'home.readTitle', { title: title }, 'aria-label')
    })
  }

  // Arrow keys also work on rack selectors and desktop hand reading links.
  function toyboxShortcutsBlocked(event, handReadingArrow) {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return true
    var target = event.target
    var rackArrow = (event.key === 'ArrowLeft' || event.key === 'ArrowRight') && target && target.closest && target.closest('.toybox-deck-controls button')
    if (target && (target.isContentEditable || (!rackArrow && !handReadingArrow && target.closest && target.closest('input, textarea, select, button, a, [role="dialog"], [contenteditable="true"]')))) return true
    return Array.prototype.some.call(document.querySelectorAll('[role="dialog"], #sidebar-menus.open, #card-toc.is-open'), function(panel) {
      return !panel.hidden && panel.getAttribute('aria-hidden') !== 'true' && panel.getClientRects().length > 0 && getComputedStyle(panel).visibility !== 'hidden'
    })
  }

  // Restore the real source a little before a phone scrolls to it. Without
  // scripting (or media-query support) the browser uses the real img directly.
  function watchRackCovers(viewport, cards) {
    var pending = new Map()
    cards.slice(2).forEach(function(card) {
      var source = card.querySelector('.toybox-lazy-cover source')
      if (source) pending.set(card, source)
    })
    if (!pending.size) return
    if (!window.IntersectionObserver || !window.matchMedia || !window.matchMedia('(max-width: 680px)').matches) {
      pending.forEach(function(source) { source.remove() })
      return
    }
    var observer = new window.IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        if (entry.isIntersecting) reveal(entry.target)
      })
    }, { root: viewport, rootMargin: '0px 144px' })
    function reveal(card) {
      var source = pending.get(card)
      if (!source) return
      source.remove()
      pending.delete(card)
      observer.unobserve(card)
    }
    pending.forEach(function(source, card) { observer.observe(card) })
    return { reveal: reveal, disconnect: function() { observer.disconnect() } }
  }

  function setupToyboxCarousel(stage, deck, viewport, track, cards) {
    if (toyboxCarouselCleanup) toyboxCarouselCleanup()

    var covers = watchRackCovers(viewport, cards)
    var previousButton = deck.querySelector('[data-toybox-direction="previous"]')
    var nextButton = deck.querySelector('[data-toybox-direction="next"]')
    var counter = deck.querySelector('.toybox-deck-counter')
    var numberButtons = Array.prototype.slice.call(deck.querySelectorAll('[data-toybox-index]'))
    var lights = deck.querySelector('.toybox-selector-lights')
    var lightFrame = 0
    var currentIndex = 0
    var switchTimer = 0
    var lastKeyStep = 0
    var rest = null
    var lastWidth = 0
    var frame = 0
    var holdFrame = 0
    var holdTimer = 0
    // True while the rack is scrolling itself, so only scrolling the visitor does picks a cartridge.
    var selfScroll = false
    var scrollIdleTimer = 0
    var touching = false
    var settleOnRelease = false
    var scrollEndEvent = 'onscrollend' in window
    var scrollBehavior = 'smooth'
    var motionQuery = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)')
    var handQuery = !document.body.classList.contains('toybox-paper') && window.matchMedia &&
      window.matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)')
    var handReadingLinks = '.post_cover a, .article-title, .toybox-card-arrow, .toybox-open-button'
    // Keep the newest articles at the leading edge, then open the desktop hand around
    // the middle of the first five. A server-rendered or touch rack still starts at 1.
    var handInitialCount = Math.min(cards.length, 5)
    if (handQuery && handQuery.matches && handInitialCount) currentIndex = Math.floor((handInitialCount - 1) / 2)

    // The rack remains available when the preferences control is hidden. Keep its effective motion preference
    // in sync with the shared toggle, system setting and the in-memory fallback for blocked storage.
    function refreshCarouselMotion() {
      // A saved “on” can re-enable optional effects, while the rack itself always honours the system setting.
      var off = readAnimationOff() || systemReducesMotion()
      scrollBehavior = off ? 'auto' : 'smooth'
      stage.classList.toggle('toybox-motion-off', off)
      if (off) {
        var handInMotion = holdFrame && handQuery && handQuery.matches
        window.clearTimeout(switchTimer)
        switchTimer = 0
        stopHolding()
        if (handInMotion) revealHandCard(cards[currentIndex], 'auto')
      }
    }

    function onCarouselStorage(event) {
      if (event.key === ANIMATION_KEY || event.key === null) refreshCarouselMotion()
    }

    function updateCounter() {
      if (counter) {
        bindToyboxText(counter, cards.length ? 'home.selectionStatus' : 'home.selectionEmpty', cards.length ? { current: currentIndex + 1, total: cards.length } : null)
      }
      numberButtons.forEach(function(button, index) {
        var current = index === currentIndex
        button.classList.toggle('is-current', current)
        button.setAttribute('aria-pressed', current ? 'true' : 'false')
      })
    }

    // With more cartridges than lights fit, the lights scroll: keep the current one in view.
    function revealLight() {
      lightFrame = 0
      var button = numberButtons[currentIndex]
      if (!lights || !button || lights.scrollWidth <= lights.clientWidth) return
      var start = button.offsetLeft
      var end = start + button.offsetWidth
      if (start < lights.scrollLeft) lights.scrollLeft = start
      else if (end > lights.scrollLeft + lights.clientWidth) lights.scrollLeft = end - lights.clientWidth
    }

    function updateSlideState() {
      var slides = Array.prototype.slice.call(track.children)
      slides.forEach(function(slide, index) {
        slide.setAttribute('aria-posinset', String(index + 1))
        slide.setAttribute('aria-setsize', String(slides.length))
      })
    }

    function viewState() {
      var width = viewport.clientWidth
      return { width: width, max: Math.max(0, viewport.scrollWidth - width), left: viewport.scrollLeft }
    }

    function clampLeft(left, view) {
      return Math.max(0, Math.min(view.max, left))
    }

    function scrollRack(left, view, behavior) {
      if (!viewport.scrollTo || Math.abs(left - view.left) < 1) return
      selfScroll = true
      viewport.scrollTo({ left: left, behavior: behavior })
    }

    function centerSelected(card, behavior) {
      var view = viewState()
      if (card) scrollRack(clampLeft(card.offsetLeft - (view.width - card.offsetWidth) / 2, view), view, behavior)
    }

    // Desktop hand cards keep the same layout box. Allow the rack to stand still unless an edge is clipped.
    function revealHandCard(card, behavior) {
      if (!card) return
      var view = viewState()
      if (!view.max) return
      var start = card.offsetLeft
      var end = start + card.offsetWidth
      var from = view.left
      var to = clampLeft(Math.max(end - view.width, Math.min(from, start)), view)
      if (Math.abs(to - from) < 1) return
      var duration = behavior === 'smooth' ? motionTime(card, 'transition', 'translate') : 0
      if (!duration) {
        scrollRack(to, view, 'auto')
        return
      }
      // Native smooth scrolling can keep travelling after an opposite keypress in Chromium.
      // Share the cancellable frame with the compact rack's hold; no layout reads while moving.
      var started
      function step(now) {
        if (started === undefined) started = now
        var progress = Math.min(1, (now - started) / duration)
        var left = Math.round(from + (to - from) * progress * (2 - progress))
        scrollRack(left, view, 'auto')
        view.left = left
        holdFrame = progress < 1 ? window.requestAnimationFrame(step) : 0
      }
      holdFrame = window.requestAnimationFrame(step)
    }

    // The rack at rest: the selection is `featured` wide and every other cartridge `regular`. Kept until a
    // switch settles, so quick switches aim at the layout they lead to, not at a frame of the transition.
    function restGeometry() {
      if (!rest) {
        var first = cards[0]
        rest = {
          start: first.offsetLeft,
          gap: cards[1].offsetLeft - first.offsetLeft - first.offsetWidth,
          featured: cards[currentIndex].offsetWidth,
          regular: cards[currentIndex === 0 ? 1 : 0].offsetWidth
        }
      }
      return rest
    }

    // Where the rack rests with the cartridge at `index` selected and centred, as far as its ends allow.
    function restingLeft(index, geometry, view) {
      return clampLeft(geometry.start + index * (geometry.regular + geometry.gap) - (view.width - geometry.featured) / 2, view)
    }

    var handEdgeFlags = { left: 'handRevealLeft', right: 'handRevealRight' }

    // Measure once per crossed card, before changing any layers. At a fixed screen Y,
    // one pixel across the rotated card face spans scale / cos(angle) screen pixels.
    function handShape(card, outgoing) {
      var rect = card.getBoundingClientRect()
      var style = window.getComputedStyle(card)
      var angle = (parseFloat(style.rotate) || 0) * Math.PI / 180
      var projection = (parseFloat(style.scale) || 1) / Math.cos(angle)
      var cut = card.dataset[handEdgeFlags[outgoing]] && parseFloat(style.getPropertyValue('--hand-cut-' + outgoing))
      return {
        top: rect.top, bottom: rect.bottom,
        centerX: (rect.left + rect.right) / 2, centerY: (rect.top + rect.bottom) / 2,
        slope: Math.tan(angle), halfWidth: card.offsetWidth * projection / 2,
        projection: projection, covered: cut > 0 ? cut * projection : 0
      }
    }

    function handEdgeAt(shape, y, side) {
      return shape.centerX - shape.slope * (y - shape.centerY) + side * shape.halfWidth
    }

    function revealHandEdges(nextIndex) {
      var step = nextIndex > currentIndex ? 1 : -1
      var incoming = step > 0 ? 'left' : 'right'
      var outgoing = step > 0 ? 'right' : 'left'
      var cuts = []
      var ownerShape = handShape(cards[currentIndex], outgoing)
      for (var i = currentIndex; i !== nextIndex; i += step) {
        var nextShape = handShape(cards[i + step], outgoing)
        var y = (Math.max(ownerShape.top, nextShape.top) + Math.min(ownerShape.bottom, nextShape.bottom)) / 2
        var overlap = step * (handEdgeAt(ownerShape, y, step) - handEdgeAt(nextShape, y, -step))
        // A reversal starts at the previous painted seam, even halfway through a reveal.
        cuts.push(Math.max(0, overlap - ownerShape.covered) / nextShape.projection + 'px')
        ownerShape = nextShape
      }
      cuts.forEach(function(cut, index) {
        var owner = currentIndex + index * step
        var card = cards[owner + step]
        delete cards[owner].dataset[handEdgeFlags[outgoing]]
        card.style.setProperty('--hand-reveal-start-' + incoming, cut)
        card.dataset[handEdgeFlags[incoming]] = '1'
      })
    }

    function clearHandReveal(event) {
      if (event.type === 'animationcancel' && handQuery && handQuery.matches && scrollBehavior === 'smooth') return
      if (event.animationName === 'toybox-hand-reveal-left') {
        delete event.target.dataset.handRevealLeft
        event.target.style.setProperty('--hand-reveal-start-left', '')
      }
      if (event.animationName === 'toybox-hand-reveal-right') {
        delete event.target.dataset.handRevealRight
        event.target.style.setProperty('--hand-reveal-start-right', '')
      }
    }

    function positionHand() {
      if (!handQuery) return
      cards.forEach(function(card, index) {
        var offset = index - currentIndex
        var distance = Math.abs(offset)
        card.style.setProperty('--hand-side', Math.sign(offset))
        card.style.setProperty('--hand-depth', Math.min(distance, 3))
        card.style.setProperty('--hand-layer', cards.length - distance)
      })
    }

    // Moves the selection without scrolling: the cartridges' modes, the counter, the lights and the labels.
    function setCurrent(nextIndex) {
      var previousCard = cards[currentIndex]
      if (handQuery && handQuery.matches && scrollBehavior === 'smooth' && window.CSS && window.CSS.registerProperty) {
        revealHandEdges(nextIndex)
      }
      currentIndex = nextIndex
      var selectedCard = cards[currentIndex]
      if (covers) covers.reveal(selectedCard)
      // Marks a selection made on the rack (not the one rendered with the page). It only ever goes onto a
      // card without it, so the paper skin's opening animation restarts without a forced reflow.
      previousCard.classList.remove('is-toybox-selected')
      selectedCard.classList.add('is-toybox-selected')
      setCartridgeCardMode(previousCard, false)
      setCartridgeCardMode(selectedCard, true)
      // Keep the next desktop layout ready even if this selection was made at a narrower width.
      positionHand()
      updateCounter()
      if (!lightFrame) lightFrame = window.requestAnimationFrame(revealLight)
      bindToyboxText(stage, 'home.currentArticle', { title: ((selectedCard.querySelector('.article-title') || {}).textContent || '').trim() }, 'aria-label')
      return selectedCard
    }

    // Keeps card's centre `anchor` px from the rack's left edge while the cartridges' sizes tween (`duration`
    // ms), scrolling the rack each frame by however far the card has moved.
    function hold(card, anchor, duration) {
      stopHolding()
      function step() {
        var view = viewState()
        scrollRack(clampLeft(card.offsetLeft + card.offsetWidth / 2 - anchor, view), view, 'auto')
      }
      function next() {
        holdFrame = window.requestAnimationFrame(next)
        step()
      }
      holdFrame = window.requestAnimationFrame(next)
      holdTimer = window.setTimeout(function() {
        stopHolding()
        rest = null
        step()
      }, duration)
    }

    function stopHolding() {
      if (holdFrame) window.cancelAnimationFrame(holdFrame)
      window.clearTimeout(holdTimer)
      holdFrame = 0
      holdTimer = 0
    }

    function selectIndex(nextIndex) {
      nextIndex = (nextIndex + cards.length) % cards.length
      if (cards.length < 2 || nextIndex === currentIndex) return
      if (handQuery && handQuery.matches) {
        onRackInput()
        // Desktop slots stay fixed. Read their geometry before setCurrent dirties layout.
        revealHandCard(cards[nextIndex], scrollBehavior)
        setCurrent(nextIndex)
        return
      }

      // Measure before any class changes, which would otherwise force a layout.
      var settleDelay = motionTime(cards[currentIndex], 'transition')
      var geometry = restGeometry()
      var view = viewState()
      stopHolding()
      var selectedCard = setCurrent(nextIndex)

      scrollRack(restingLeft(currentIndex, geometry, view), view, scrollBehavior)

      // Switches never wait for each other; this only corrects the centring once the last one has settled.
      window.clearTimeout(switchTimer)
      switchTimer = window.setTimeout(function() {
        switchTimer = 0
        rest = null
        centerSelected(selectedCard, scrollBehavior)
      }, settleDelay)
    }

    function onHandClick(event) {
      if (!handQuery || !handQuery.matches || event.defaultPrevented || event.button !== 0 || event.detail === 0 ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || (event.pointerType && event.pointerType !== 'mouse')) return
      var target = event.target
      var card = target.closest('.recent-post-item')
      var index = cards.indexOf(card)
      if (index < 0 || index === currentIndex) return
      var link = target.closest('a[href]')
      if (link && (!link.matches(handReadingLinks) ||
          link.hasAttribute('download') || (link.target && link.target !== '_self'))) return
      event.preventDefault()
      selectIndex(index)
    }

    function onHandFocus(event) {
      if (!handQuery || !handQuery.matches || !keyboardFocusInRack()) return
      var card = event.target.closest('.recent-post-item')
      var index = cards.indexOf(card)
      if (index < 0 || index === currentIndex) return
      selectIndex(index)
      // When tabbing backwards into an idle card, its arrow becomes the selected card's read link.
      if (event.target.matches('.toybox-card-arrow')) card.querySelector('.toybox-open-button').focus({ preventScroll: true })
    }

    function select(direction) {
      selectIndex((currentIndex + direction + cards.length) % cards.length)
    }

    // How much of card the rack shows, from 0 to 1.
    function shownPart(card, view) {
      var shown = Math.min(card.offsetLeft + card.offsetWidth, view.left + view.width) - Math.max(card.offsetLeft, view.left)
      return Math.max(0, shown) / card.offsetWidth
    }

    // The cartridge whose centre is nearest the middle of the rack.
    function middleIndex(view) {
      var middle = view.left + view.width / 2
      var nearest = currentIndex
      var distance = Infinity
      cards.forEach(function(card, index) {
        var offset = Math.abs(card.offsetLeft + card.offsetWidth / 2 - middle)
        if (offset < distance) {
          distance = offset
          nearest = index
        }
      })
      return nearest
    }

    function keyboardFocusInRack() {
      var active = document.activeElement
      if (!active || active === viewport || !viewport.contains(active)) return false
      try { return active.matches(':focus-visible') } catch (error) { return true }
    }

    // Once the visitor has scrolled most of the selected cartridge out of the rack, the selection (counter,
    // lights and Ⓐ) moves to the cartridge in the middle, and the rack only keeps that one where the visitor
    // left it while it grows. The rack's own scrolls are skipped, and so is scrolling that revealed keyboard
    // focus: changing the selection there could hide the focused link.
    function onScrollSettled() {
      window.clearTimeout(scrollIdleTimer)
      scrollIdleTimer = 0
      settleOnRelease = false
      if (selfScroll || switchTimer || holdFrame) {
        selfScroll = false
        return
      }
      if (cards.length < 2 || keyboardFocusInRack()) return
      var view = viewState()
      if (shownPart(cards[currentIndex], view) >= 0.5) return
      var index = middleIndex(view)
      if (index === currentIndex) return
      if (handQuery && handQuery.matches) {
        setCurrent(index)
        return
      }
      var card = cards[index]
      var anchor = card.offsetLeft + card.offsetWidth / 2 - view.left
      var duration = motionTime(cards[currentIndex], 'transition')
      // Measured at rest, for a switch made while this cartridge is still growing.
      restGeometry()
      setCurrent(index)
      hold(card, anchor, duration)
    }

    // Without scrollend, the rack counts as settled once it has not moved for 150ms with no finger on it.
    function onScroll() {
      window.clearTimeout(scrollIdleTimer)
      scrollIdleTimer = window.setTimeout(function() {
        scrollIdleTimer = 0
        if (touching) settleOnRelease = true
        else onScrollSettled()
      }, 150)
    }

    function onTouchStart() {
      touching = true
    }

    function onTouchEnd() {
      touching = false
      if (settleOnRelease) onScroll()
    }

    // Input on the rack means the visitor is scrolling it: stop treating the scroll as the rack's own, and
    // drop the pending re-centring or hold so neither can pull the rack back.
    function onRackInput() {
      selfScroll = false
      window.clearTimeout(switchTimer)
      switchTimer = 0
      stopHolding()
    }

    // Vertical wheels over the rack scroll the page, not the rack.
    function onRackWheel(event) {
      if (event.deltaX || event.shiftKey) onRackInput()
    }

    // Mobile address bars resize the window as the page scrolls; only a change in the rack's width re-centres.
    // A width that crosses a breakpoint also starts the cartridges' size transitions, so the selection is kept
    // centred until they have run.
    function recentre() {
      frame = 0
      var width = viewport.clientWidth
      if (width === lastWidth) return
      var resized = lastWidth > 0
      lastWidth = width
      rest = null
      var card = cards[currentIndex]
      if (handQuery && handQuery.matches) {
        onRackInput()
        revealHandCard(card, 'auto')
        return
      }
      window.clearTimeout(switchTimer)
      switchTimer = 0
      centerSelected(card, 'auto')
      if (card && resized) hold(card, width / 2, motionTime(card, 'transition'))
    }

    function onResize() {
      if (!frame) frame = window.requestAnimationFrame(recentre)
    }

    function onKeydown(event) {
      var arrow = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
      var openKey = event.key === 'a' || event.key === 'A'
      // Compare the key first: the overlay check reads layout on every press.
      if ((!arrow && !openKey) || !deck.isConnected) return
      var readingArrow = arrow && handQuery && handQuery.matches && event.target && event.target.matches &&
        event.target.matches(handReadingLinks) && viewport.contains(event.target)
      if (toyboxShortcutsBlocked(event, readingArrow)) return
      if (arrow) {
        event.preventDefault()
        // A held key steps at most every 120ms rather than at the keyboard's repeat rate.
        var now = Date.now()
        if (event.repeat && now - lastKeyStep < 120) return
        lastKeyStep = now
        select(event.key === 'ArrowLeft' ? -1 : 1)
        if (readingArrow) cards[currentIndex].querySelector('.article-title').focus({ preventScroll: true })
        return
      }
      // Gamepad "A": open the selected cartridge, mirroring its Ⓐ button.
      if (!event.repeat && gamepadKeysEnabled()) {
        var selected = cards[currentIndex]
        var link = selected && selected.querySelector('.toybox-open-button, a.article-title, .toybox-card-arrow')
        if (!link) return
        event.preventDefault()
        link.click()
      }
    }

    if (previousButton) previousButton.addEventListener('click', function() { select(-1) })
    if (nextButton) nextButton.addEventListener('click', function() { select(1) })
    numberButtons.forEach(function(button, index) {
      button.addEventListener('click', function() { selectIndex(index) })
    })
    if (cards.length < 2) {
      if (previousButton) previousButton.disabled = true
      if (nextButton) nextButton.disabled = true
    }
    document.addEventListener('keydown', onKeydown)
    window.addEventListener('resize', onResize)
    window.addEventListener('pixel-animation-toggle', refreshCarouselMotion)
    window.addEventListener('storage', onCarouselStorage)
    if (motionQuery && motionQuery.addEventListener) motionQuery.addEventListener('change', refreshCarouselMotion)
    else if (motionQuery && motionQuery.addListener) motionQuery.addListener(refreshCarouselMotion)
    viewport.addEventListener('animationend', clearHandReveal)
    viewport.addEventListener('animationcancel', clearHandReveal)
    viewport.addEventListener('click', onHandClick)
    viewport.addEventListener('focusin', onHandFocus)
    viewport.addEventListener('pointerdown', onRackInput, { passive: true })
    viewport.addEventListener('wheel', onRackWheel, { passive: true })
    if (scrollEndEvent) {
      viewport.addEventListener('scrollend', onScrollSettled)
    } else {
      viewport.addEventListener('scroll', onScroll, { passive: true })
      viewport.addEventListener('touchstart', onTouchStart, { passive: true })
      viewport.addEventListener('touchend', onTouchEnd, { passive: true })
      viewport.addEventListener('touchcancel', onTouchEnd, { passive: true })
    }
    refreshCarouselMotion()
    // The parser bootstrap only changes the desktop hand's geometry. Normalise every
    // card here too, so touch and paper retain their labels and aria-current state.
    cards.forEach(function(card, index) {
      setCartridgeCardMode(card, index === currentIndex)
      bindCartridgeLabels(card, cards.length)
    })
    positionHand()
    updateCounter()
    updateSlideState()
    bindToyboxText(stage, 'home.currentArticle', { title: (((cards[currentIndex] && cards[currentIndex].querySelector('.article-title')) || {}).textContent || '').trim() }, 'aria-label')
    frame = window.requestAnimationFrame(recentre)

    toyboxCarouselCleanup = function() {
      if (covers) covers.disconnect()
      document.removeEventListener('keydown', onKeydown)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pixel-animation-toggle', refreshCarouselMotion)
      window.removeEventListener('storage', onCarouselStorage)
      if (motionQuery && motionQuery.removeEventListener) motionQuery.removeEventListener('change', refreshCarouselMotion)
      else if (motionQuery && motionQuery.removeListener) motionQuery.removeListener(refreshCarouselMotion)
      viewport.removeEventListener('animationend', clearHandReveal)
      viewport.removeEventListener('animationcancel', clearHandReveal)
      viewport.removeEventListener('click', onHandClick)
      viewport.removeEventListener('focusin', onHandFocus)
      viewport.removeEventListener('pointerdown', onRackInput)
      viewport.removeEventListener('wheel', onRackWheel)
      viewport.removeEventListener('scrollend', onScrollSettled)
      viewport.removeEventListener('scroll', onScroll)
      viewport.removeEventListener('touchstart', onTouchStart)
      viewport.removeEventListener('touchend', onTouchEnd)
      viewport.removeEventListener('touchcancel', onTouchEnd)
      window.clearTimeout(switchTimer)
      window.clearTimeout(scrollIdleTimer)
      stopHolding()
      if (frame) window.cancelAnimationFrame(frame)
      if (lightFrame) window.cancelAnimationFrame(lightFrame)
      toyboxCarouselCleanup = null
    }
  }

  // A and B are single-character shortcuts (WCAG 2.1.4), so they only work
  // while their off switch is on the page. It lives in the preferences panel,
  // which `toybox.settings.enable: false` leaves out; the keys are off there.
  // With the switch they stay on unless 'off' is stored.
  function gamepadKeysEnabled() {
    if (!document.getElementById('toybox-gamepad-keys-btn')) return false
    if (gamepadKeysPreference !== null) return gamepadKeysPreference !== 'off'
    try {
      return window.localStorage.getItem(GAMEPAD_KEYS_KEY) !== 'off'
    } catch (error) {
      return true
    }
  }

  function writeGamepadKeysPreference(value) {
    try {
      window.localStorage.setItem(GAMEPAD_KEYS_KEY, value)
      gamepadKeysPreference = null
    } catch (error) {
      gamepadKeysPreference = value
    }
  }

  // No aria-label: the visible label names the toggle and aria-pressed carries its state.
  function syncGamepadKeysBtn() {
    var b = document.getElementById('toybox-gamepad-keys-btn')
    if (!b) return
    var refresh = function() {
      var enabled = gamepadKeysEnabled()
      b.setAttribute('aria-pressed', String(enabled))
      bindToyboxText(b.querySelector('.toybox-action-label'), enabled ? 'rightside.gamepadKeysOn' : 'rightside.gamepadKeysOff')
    }
    refresh()
    if (b.dataset.gamepadKeysBound) return
    b.dataset.gamepadKeysBound = 'true'
    b.addEventListener('click', function() {
      writeGamepadKeysPreference(gamepadKeysEnabled() ? 'off' : 'on')
      refresh()
    })
    window.addEventListener('storage', function(event) {
      if (event.key === GAMEPAD_KEYS_KEY || event.key === null) refresh()
    })
  }

  // Gamepad "B": back out one level, matching the console metaphor site-wide.
  // In read mode it exits read mode; on other non-home pages it returns to the
  // previous page only when that page was on this site, and otherwise does
  // nothing, so one stray press never leaves the article or the site.
  function onToyboxGamepadBack(event) {
    if ((event.key !== 'b' && event.key !== 'B') || event.repeat) return
    if (!gamepadKeysEnabled() || toyboxShortcutsBlocked(event)) return
    var target = event.target
    if (target && ((target.matches && target.matches('input, textarea, select')) || target.isContentEditable)) return

    if (document.body.classList.contains('read-mode')) {
      var exitButton = document.querySelector('.exit-readmode')
      if (exitButton) {
        event.preventDefault()
        exitButton.click()
      }
      return
    }

    if (document.body.classList.contains('toybox-home')) return

    var cameFromThisSite = false
    try {
      cameFromThisSite = !!document.referrer && new URL(document.referrer).origin === window.location.origin
    } catch (error) {}
    if (!cameFromThisSite || window.history.length < 2) return
    event.preventDefault()
    window.history.back()
  }

  document.addEventListener('keydown', onToyboxGamepadBack)

  function rackTrack(recentPosts) {
    return recentPosts && recentPosts.querySelector ? recentPosts.querySelector('.toybox-card-track') : null
  }

  function setupToyboxPageMotion(body, pagination, currentPage) {
    var incomingDirection = body.classList.contains('toybox-page-leaving') ? body.dataset.toyboxPageDirection || '' : ''
    var recentPosts = body.querySelector('#recent-posts')
    try {
      incomingDirection = sessionStorage.getItem(TOYBOX_PAGE_MOTION_KEY) || incomingDirection
      sessionStorage.removeItem(TOYBOX_PAGE_MOTION_KEY)
    } catch (error) {}

    var arrivalTimer
    if (incomingDirection === 'next' || incomingDirection === 'previous') {
      body.dataset.toyboxPageDirection = incomingDirection
      body.classList.remove('toybox-page-leaving')
      body.classList.add('toybox-page-entering')
      if (recentPosts) recentPosts.setAttribute('aria-busy', 'false')
      if (pagination) pagination.setAttribute('aria-busy', 'false')
      // Reached only after AJAX replacement or a full-page fallback succeeds.
      document.dispatchEvent(new CustomEvent('toybox:page-arrived', {
        detail: {
          current: currentPage,
          total: pagination && parseInt(pagination.dataset.totalPages, 10) || currentPage,
          direction: incomingDirection
        }
      }))
      // The arrival plays once; the classes go when it has finished, whatever skin or motion setting.
      arrivalTimer = window.setTimeout(function() {
        body.classList.remove('toybox-page-entering')
        delete body.dataset.toyboxPageDirection
      }, motionTime(rackTrack(recentPosts), 'animation'))
    }

    if (!pagination || pagination.dataset.toyboxMotionReady) return
    pagination.dataset.toyboxMotionReady = '1'
    var pagePending = false

    if (!toyboxHistoryBound) {
      toyboxHistoryBound = true
      window.addEventListener('popstate', function() {
        location.reload()
      })
    }

    function navigateToPage(href, targetPage, trigger) {
      if (pagePending || targetPage === currentPage) return
      var targetUrl
      try {
        targetUrl = new URL(href, location.href)
      } catch (error) {
        return
      }
      if (targetUrl.origin !== location.origin) return
      targetUrl.hash = ''

      pagePending = true
      var direction = targetPage < currentPage ? 'previous' : 'next'
      var pageSelect = pagination.querySelector('#toybox-page-select')
      if (pageSelect) pageSelect.disabled = true
      pagination.setAttribute('aria-busy', 'true')
      if (recentPosts) recentPosts.setAttribute('aria-busy', 'true')
      function restorePager() {
        pagePending = false
        if (pageSelect) {
          pageSelect.selectedIndex = currentPage - 1
          pageSelect.disabled = false
        }
        pagination.setAttribute('aria-busy', 'false')
        if (recentPosts) recentPosts.setAttribute('aria-busy', 'false')
        body.classList.remove('toybox-page-leaving')
      }
      // The rack stays usable while the next page loads, so the visitor may open a cartridge
      // meanwhile. A page kept in the back/forward cache would finish the flip once Back restores
      // it, replacing the rack and pushing a history entry over the post just read. Leaving drops
      // the flip instead, and the page comes back as it was before the click.
      var abandoned = false
      var request = window.AbortController ? new window.AbortController() : null
      function abandon() {
        abandoned = true
        window.removeEventListener('pagehide', abandon)
        if (request) request.abort()
        restorePager()
        // An arrival still playing when the visitor left is over by the time they come back.
        if (arrivalTimer) window.clearTimeout(arrivalTimer)
        body.classList.remove('toybox-page-entering')
        delete body.dataset.toyboxPageDirection
      }
      window.addEventListener('pagehide', abandon)
      // Leave the old rack visible while the browser loads the fallback document. Restoring
      // its picker also keeps this page usable when Back restores it from the bfcache.
      function openFullPage() {
        window.removeEventListener('pagehide', abandon)
        restorePager()
        try { sessionStorage.setItem(TOYBOX_PAGE_MOTION_KEY, direction) } catch (error) {}
        location.assign(targetUrl.href)
      }
      if (!window.fetch) {
        openFullPage()
        return
      }

      var importedPosts, nextTitle
      window.fetch(targetUrl.pathname + targetUrl.search, {
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'toybox-pagination' },
        signal: request ? request.signal : undefined
      }).then(function(response) {
        if (!response.ok) throw new Error('分页加载失败：' + response.status)
        return response.text()
      }).then(function(html) {
        if (abandoned) return
        var parsed = new DOMParser().parseFromString(html, 'text/html')
        var nextPosts = parsed.querySelector('#recent-posts')
        if (!nextPosts || !recentPosts || !recentPosts.isConnected) throw new Error('分页内容缺失')
        importedPosts = document.importNode(nextPosts, true)
        nextTitle = parsed.title

        // Start fading only once the replacement is ready. Interrupting an arrival cancels
        // its keyframes immediately, so swap straight through to the new arrival in that case.
        var wasArriving = body.classList.contains('toybox-page-entering')
        if (arrivalTimer) window.clearTimeout(arrivalTimer)
        body.dataset.toyboxPageDirection = direction
        body.classList.remove('toybox-page-entering')
        body.classList.add('toybox-page-leaving')
        var leaveTime = wasArriving ? 0 : motionTime(rackTrack(recentPosts), 'transition', 'opacity')
        if (leaveTime > 0) return new Promise(function(resolve) { window.setTimeout(resolve, leaveTime) })
      }).then(function() {
        if (abandoned) return
        window.removeEventListener('pagehide', abandon)
        var previousScrollTop = window.scrollY
        if (toyboxCarouselCleanup) toyboxCarouselCleanup()
        recentPosts.replaceWith(importedPosts)
        history.pushState({ toyboxPage: targetPage }, '', targetUrl.pathname + targetUrl.search)
        if (nextTitle) document.title = nextTitle
        window.scrollTo({ top: previousScrollTop, left: 0, behavior: 'auto' })
        enhancePixelUi()
        // The fetched cards carry server-rendered stamps: relabel their tooltips in the current language,
        // and convert them as the first page's were when home dates are relative (btf.relativeDate checks).
        if (typeof btf !== 'undefined' && typeof btf.relativeDate === 'function') btf.relativeDate(importedPosts)
        if (window.lazyLoadInstance) window.lazyLoadInstance.update()
        var focusSelector = trigger.tagName === 'SELECT' ? '#toybox-page-select' : trigger.classList.contains('prev') ? '.toybox-page-step.prev' : '.toybox-page-step.next'
        var focusTarget = importedPosts.querySelector(focusSelector) || importedPosts.querySelector('#toybox-page-select')
        if (focusTarget && focusTarget.disabled) focusTarget = importedPosts.querySelector('#toybox-page-select')
        if (focusTarget) focusTarget.focus({ preventScroll: true })
        window.requestAnimationFrame(function() {
          window.scrollTo({ top: previousScrollTop, left: 0, behavior: 'auto' })
        })
      }).catch(function() {
        // Aborting rejects the request too; a dropped flip opens nothing.
        if (!abandoned) openFullPage()
      })
    }

    pagination.querySelectorAll('a[data-toybox-page]').forEach(function(link) {
      link.addEventListener('click', function(event) {
        if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || link.target === '_blank') return
        event.preventDefault()
        event.stopPropagation()
        navigateToPage(link.href, parseInt(link.dataset.toyboxPage, 10), link)
      })
    })
    var picker = pagination.querySelector('#toybox-page-select')
    if (picker) picker.addEventListener('change', function() {
      var selected = picker.options[picker.selectedIndex]
      navigateToPage(selected.value, parseInt(selected.dataset.page, 10), picker)
    })
  }

  function enhanceToyboxHome() {
    var body = document.body
    var posts = document.getElementById('recent-posts')
    var stage = posts && posts.querySelector('.toybox-stage')
    if (!stage || posts.dataset.toyboxReady) return
    var deck = stage.querySelector('.toybox-recent-deck')
    var viewport = deck.querySelector('.toybox-card-row')
    var track = deck.querySelector('.toybox-card-track')
    var cards = Array.prototype.slice.call(track.querySelectorAll('.recent-post-item'))
    var pagination = posts.querySelector('#pagination')
    var currentPage = parseInt(pagination.dataset.currentPage, 10) || 1
    var totalPage = parseInt(pagination.dataset.totalPages, 10) || 1
    deck.querySelectorAll('[data-toybox-index]').forEach(function(button, index) {
      bindToyboxText(button, 'home.selectIndex', { index: index + 1 }, 'aria-label')
    })
    setupToyboxCarousel(stage, deck, viewport, track, cards)
    bindToyboxText(pagination, 'home.cartridgePagination', { current: currentPage, total: totalPage }, 'aria-label')
    pagination.querySelectorAll('.toybox-page-step').forEach(function(link) {
      var key = link.classList.contains('prev') ? 'common.previousPage' : 'common.nextPage'
      bindToyboxText(link, key, null, 'aria-label')
      bindToyboxText(link, key, null, 'title')
    })
    deck.querySelectorAll('[data-toybox-direction]').forEach(function(button) {
      bindToyboxText(button, button.dataset.toyboxDirection === 'previous' ? 'home.previous' : 'home.next', null, 'title')
    })
    setupToyboxPageMotion(body, pagination, currentPage)
    posts.dataset.toyboxReady = '1'
  }

  function wrapMediaElement(el) {
    var wrapper = document.createElement('div')
    wrapper.className = 'pixel-media-frame'
    el.parentNode.insertBefore(wrapper, el)
    wrapper.appendChild(el)
  }

  // Frame article media: the paragraph that holds it, otherwise a new wrapper.
  function frameMedia(el) {
    var paragraph = el.parentElement && el.parentElement.tagName === 'P' ? el.parentElement : null
    if (paragraph) paragraph.classList.add('pixel-media-frame')
    else wrapMediaElement(el)
  }

  function decorateArticleMedia() {
    var article = document.querySelector('#article-container')
    if (!article) return

    article.querySelectorAll('img').forEach(function(img) {
      if (img.closest('.gallery, figure.gallery-group, .flink, .highlight, .avatar-img, .pixel-media-frame')) return
      frameMedia(img.parentElement && img.parentElement.tagName === 'A' ? img.parentElement : img)
    })
    article.querySelectorAll('.video-container').forEach(function(video) {
      video.classList.add('pixel-media-frame')
    })
    article.querySelectorAll('iframe').forEach(function(frame) {
      if (!frame.closest('.video-container, .pixel-media-frame')) frameMedia(frame)
    })
    article.querySelectorAll('video, .aplayer').forEach(function(media) {
      if (!media.closest('.pixel-media-frame')) wrapMediaElement(media)
    })
  }

  function setupReadingProgress() {
    var post = document.querySelector('#body-wrap.post #post')
    var article = post && post.querySelector('#article-container')
    var meter = article && post.querySelector('.pixel-reading-meter')
    if (!meter || (readingProgressTarget && readingProgressTarget.meter === meter)) return

    // The reading layout is rendered by Hexo; only progress is enhanced here.
    readingProgressTarget = {
      article: article,
      meter: meter,
      value: meter.querySelector('.pixel-reading-meter-value'),
      path: normPath(location.pathname)
    }
    bindReadingProgress()
    if (readingProgressObserver) readingProgressObserver.disconnect()
    if (window.ResizeObserver) {
      readingProgressObserver = new window.ResizeObserver(scheduleReadingProgress)
      readingProgressObserver.observe(article)
    }
    scheduleReadingProgress()
  }

  function updateReadingProgress() {
    readingProgressFrame = 0
    var target = readingProgressTarget
    if (!target || !target.article.isConnected || !target.meter.isConnected) return

    var rect = target.article.getBoundingClientRect()
    var startLine = window.innerHeight * 0.28
    var travel = Math.max(1, target.article.scrollHeight - window.innerHeight * 0.55)
    var progress = Math.max(0, Math.min(100, Math.round(((startLine - rect.top) / travel) * 100)))

    // Unchanged text writes would still replace the text node and wake DOM observers.
    if (target.lastProgress !== progress) {
      target.lastProgress = progress
      target.meter.style.setProperty('--reading-progress', String(progress / 100))
      target.meter.setAttribute('aria-valuenow', String(progress))
      target.value.textContent = progress + '%'
    }

    if (progress >= 98 && markClearedPath(target.path)) applyClearedState()
    if (window.ToyboxSave) window.ToyboxSave.update({ article: target.article, path: target.path, progress: progress })
  }

  function scheduleReadingProgress() {
    if (readingProgressFrame) return
    readingProgressFrame = window.requestAnimationFrame(updateReadingProgress)
  }

  function bindReadingProgress() {
    if (readingProgressBound) return
    readingProgressBound = true
    window.addEventListener('scroll', scheduleReadingProgress, { passive: true })
    window.addEventListener('resize', scheduleReadingProgress, { passive: true })
  }

  // No aria-label, as on the A/B switch: the visible label names the toggle, so the name always agrees
  // with aria-pressed, which carries its state. With the system reduced-motion setting on, card tilt
  // and CSS transitions stay reduced whatever the toggle says, so the tooltip mentions it.
  function syncAnimButtonState(btn, off, reduced) {
    var labelKey = off ? 'rightside.motionOff' : 'rightside.motionOn'
    var titleKey = off
      ? (reduced ? 'rightside.motionOffReduced' : 'rightside.motionOff')
      : (reduced ? 'rightside.motionOnReduced' : 'rightside.motionOn')
    btn.classList.toggle('anim-off', off)
    btn.setAttribute('aria-pressed', String(!off))
    bindToyboxText(btn, titleKey, null, 'title')
    bindToyboxText(btn.querySelector('.toybox-action-label'), labelKey)
  }

  // Built on first open: the 123-cell lab stays out of the homepage DOM until used.
  function buildSpritePanel() {
    var panel = document.createElement('section')
    panel.id = 'pixel-sprite-test-panel'
    panel.className = 'pixel-sprite-test-panel'
    panel.hidden = true
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-modal', 'false')
    panel.setAttribute('aria-labelledby', 'pixel-sprite-test-title')

    var cells = []
    for (var index = 0; index < 123; index++) {
      var group = index < 30 ? 'retro' : index < 80 ? 'cute' : 'platform'
      cells.push(
        '<button class="pixel-sprite-test-cell" type="button" data-sprite-index="' + index + '" data-sprite-group="' + group + '">' +
          '<span class="pixel-sprite-test-icon" style="--sprite-x:' + ((index % 8) * -32) + 'px;--sprite-y:' + (Math.floor(index / 8) * -32) + 'px" aria-hidden="true"></span>' +
          '<small>' + String(index).padStart(3, '0') + '</small>' +
        '</button>'
      )
    }

    panel.innerHTML = [
      '<header class="pixel-sprite-test-header">',
        '<div><strong id="pixel-sprite-test-title">SPRITE TEST</strong><span></span></div>',
        '<button class="pixel-sprite-test-close" type="button"><i class="fas fa-times" aria-hidden="true"></i></button>',
      '</header>',
      '<div class="pixel-sprite-test-filters" role="group">',
        '<button type="button" class="is-active" data-sprite-filter="all"></button>',
        '<button type="button" data-sprite-filter="retro"></button>',
        '<button type="button" data-sprite-filter="cute"></button>',
        '<button type="button" data-sprite-filter="platform"></button>',
      '</div>',
      '<div class="pixel-sprite-test-stage">',
        '<span class="pixel-sprite-test-preview" aria-hidden="true"><span class="pixel-sprite-test-preview-sprite" hidden></span></span>',
        '<div>',
          '<div class="pixel-sprite-test-status" aria-live="polite"></div>',
          '<div class="pixel-sprite-test-note" aria-live="polite" hidden></div>',
        '</div>',
      '</div>',
      '<div class="pixel-sprite-test-grid">' + cells.join('') + '</div>'
    ].join('')
    document.body.appendChild(panel)

    var closeButton = panel.querySelector('.pixel-sprite-test-close')
    var filters = panel.querySelector('.pixel-sprite-test-filters')
    var status = panel.querySelector('.pixel-sprite-test-status')
    var preview = panel.querySelector('.pixel-sprite-test-preview')
    var previewSprite = panel.querySelector('.pixel-sprite-test-preview-sprite')
    var note = panel.querySelector('.pixel-sprite-test-note')
    var grid = panel.querySelector('.pixel-sprite-test-grid')

    // The pick always shows in the panel. The note says why it stays still, or
    // else `railKey` why it did not reach the side rails ('' hides the note).
    function syncPreview(railKey) {
      var blocker = motionBlockerKey()
      preview.classList.toggle('is-moving', !blocker)
      note.hidden = !(blocker || railKey)
      if (!note.hidden) bindToyboxText(note, blocker || railKey)
    }

    var resyncPreview = function() { syncPreview('') }
    window.addEventListener('pixel-animation-toggle', resyncPreview)
    window.addEventListener('storage', function(event) {
      if (event.key === ANIMATION_KEY || event.key === null) resyncPreview()
    })
    var reducedQuery = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reducedQuery && reducedQuery.addEventListener) reducedQuery.addEventListener('change', resyncPreview)
    else if (reducedQuery && reducedQuery.addListener) reducedQuery.addListener(resyncPreview)
    resyncPreview()

    bindToyboxText(panel.querySelector('.pixel-sprite-test-header span'), 'sprite.runtimeCount', { count: 123 })
    bindToyboxText(closeButton, 'sprite.close', null, 'aria-label')
    bindToyboxText(closeButton, 'sprite.close', null, 'title')
    bindToyboxText(filters, 'sprite.filterLabel', null, 'aria-label')
    bindToyboxText(panel.querySelector('[data-sprite-filter="all"]'), 'sprite.filterAll')
    bindToyboxText(panel.querySelector('[data-sprite-filter="retro"]'), 'sprite.filterRetro')
    bindToyboxText(panel.querySelector('[data-sprite-filter="cute"]'), 'sprite.filterCute')
    bindToyboxText(panel.querySelector('[data-sprite-filter="platform"]'), 'sprite.filterPlatform')
    bindToyboxText(status, 'sprite.dropHint')
    grid.querySelectorAll('.pixel-sprite-test-cell').forEach(function(cell) {
      bindToyboxText(cell, 'sprite.preview', { index: String(cell.dataset.spriteIndex).padStart(3, '0') }, 'aria-label')
    })

    closeButton.addEventListener('click', function() {
      panel.hidden = true
      var currentButton = document.getElementById('pixel-sprite-test-btn')
      if (currentButton) {
        currentButton.classList.remove('is-active')
        currentButton.setAttribute('aria-expanded', 'false')
        bindToyboxText(currentButton, 'rightside.spriteLab', null, 'aria-label')
        bindToyboxText(currentButton.querySelector('.toybox-action-label'), 'rightside.spriteLab')
        currentButton.focus()
      }
    })

    filters.addEventListener('click', function(event) {
      var filterButton = event.target.closest('[data-sprite-filter]')
      if (!filterButton) return
      var filter = filterButton.dataset.spriteFilter
      filters.querySelectorAll('[data-sprite-filter]').forEach(function(item) {
        item.classList.toggle('is-active', item === filterButton)
      })
      grid.querySelectorAll('.pixel-sprite-test-cell').forEach(function(cell) {
        cell.hidden = filter !== 'all' && cell.dataset.spriteGroup !== filter
      })
    })

    grid.addEventListener('click', function(event) {
      var cell = event.target.closest('.pixel-sprite-test-cell')
      if (!cell) return
      var index = Number(cell.dataset.spriteIndex)
      var groupKeys = { retro: 'sprite.groupRetro', cute: 'sprite.groupCute', platform: 'sprite.groupPlatform' }
      grid.querySelectorAll('.pixel-sprite-test-cell.is-active').forEach(function(item) {
        item.classList.remove('is-active')
      })
      cell.classList.add('is-active')
      bindToyboxText(status, 'sprite.previewStatus', {
        index: String(index).padStart(3, '0'),
        group: toyboxText(groupKeys[cell.dataset.spriteGroup])
      })
      previewSprite.style.setProperty('--sprite-x', (index % 8) * -32 + 'px')
      previewSprite.style.setProperty('--sprite-y', Math.floor(index / 8) * -32 + 'px')
      previewSprite.hidden = false
      // pixel-particles.js answers through the shared detail: `shown` is false
      // when every rail slot sits under this panel or motion is off.
      var detail = { index: index }
      window.dispatchEvent(new CustomEvent('pixel-sprite-preview', { detail: detail }))
      syncPreview(detail.shown === false ? 'sprite.railCovered' : '')
    })

    // Esc closes the lab unless a layer above it (the lightbox) has the key.
    document.addEventListener('keydown', function(event) {
      if (event.key !== 'Escape' || panel.hidden || event.defaultPrevented || document.querySelector('.fancybox__container')) return
      event.preventDefault()
      closeButton.click()
    })
    return panel
  }

  function setupSpriteTest() {
    var button = document.getElementById('pixel-sprite-test-btn')
    var panel = document.getElementById('pixel-sprite-test-panel')
    if (!button) {
      if (panel) panel.hidden = true
      return
    }

    var isHome = document.body && document.body.classList.contains('toybox-home')
    if (!isHome) {
      if (panel) panel.hidden = true
      button.setAttribute('aria-expanded', 'false')
      return
    }

    if (button.dataset.spriteTestBound) return
    button.dataset.spriteTestBound = 'true'
    button.addEventListener('click', function() {
      var lab = document.getElementById('pixel-sprite-test-panel') || buildSpritePanel()
      var open = lab.hidden
      lab.hidden = !open
      button.classList.toggle('is-active', open)
      button.setAttribute('aria-expanded', String(open))
      bindToyboxText(button, open ? 'rightside.closeSpriteLab' : 'rightside.spriteLab', null, 'aria-label')
      bindToyboxText(button.querySelector('.toybox-action-label'), open ? 'rightside.closeSpriteLab' : 'rightside.spriteLab')
      if (open) {
        if (window.ToyboxSettings && window.ToyboxSettings.closePanel) window.ToyboxSettings.closePanel()
        lab.querySelector('.pixel-sprite-test-cell:not([hidden])').focus()
      }
    })
  }

  // Storage can be blocked entirely or refuse writes; the toggle then keeps its choice in memory.
  function storedAnimationPreference() {
    if (animationPreference !== null) return animationPreference
    try {
      return window.localStorage.getItem(ANIMATION_KEY)
    } catch (error) {
      return null
    }
  }

  function systemReducesMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  }

  // A stored 'on' or 'off' wins; without one the system setting decides, the
  // same rule pixel-particles.js and pixel-dino.js apply.
  function readAnimationOff() {
    var stored = storedAnimationPreference()
    return stored === 'off' || (stored !== 'on' && systemReducesMotion())
  }

  // Why sprites are held still: the motion toggle, the system setting, or '' when they move.
  // The preview hop is CSS that plays only without system reduced motion (sprite-lab.css), so
  // there a stored 'on' cannot start it, though it still moves the side rails.
  function motionBlockerKey() {
    if (storedAnimationPreference() === 'off') return 'sprite.motionOff'
    return systemReducesMotion() ? 'sprite.motionReduced' : ''
  }

  function writeAnimationPreference(value) {
    try {
      window.localStorage.setItem(ANIMATION_KEY, value)
      animationPreference = null
    } catch (error) {
      animationPreference = value
    }
  }

  // ── 同步 rightside 手柄按钮初始状态 ─────────────────────────
  function syncBtn() {
    var b = document.getElementById('pixel-anim-btn')
    if (!b) return
    var refresh = function() { syncAnimButtonState(b, readAnimationOff(), systemReducesMotion()) }
    refresh()
    if (b.dataset.pixelToggleBound) return
    b.dataset.pixelToggleBound = 'true'
    b.addEventListener('click', function() {
      var wasOff = readAnimationOff()
      writeAnimationPreference(wasOff ? 'on' : 'off')
      syncAnimButtonState(b, !wasOff, systemReducesMotion())
      window.dispatchEvent(new CustomEvent('pixel-animation-toggle', {
        detail: { enabled: wasOff }
      }))
    })
    // Without a stored choice the button follows the system setting live, and
    // a choice made in another tab shows up here too.
    var query = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)')
    if (query && query.addEventListener) query.addEventListener('change', refresh)
    else if (query && query.addListener) query.addListener(refresh)
    window.addEventListener('storage', function(event) {
      if (event.key === ANIMATION_KEY || event.key === null) refresh()
    })
  }

  // 把路径归一化：去掉 index.html、去掉尾部斜杠（根路径除外）
  function normPath(p) {
    p = p.replace(/index\.html?$/i, '')
    if (p.length > 1) p = p.replace(/\/+$/, '')
    return p || '/'
  }

  // A normalized path relative to GLOBAL_CONFIG.root ('/blog/about' → '/about'
  // under /blog/), or '' outside it. Under a project root the home link would
  // otherwise be a prefix of every page.
  function stripRoot(path) {
    var root = normPath(rootPath(''))
    if (root === '/' || !path) return path
    if (path === root) return '/'
    return path.indexOf(root + '/') === 0 ? path.slice(root.length) : ''
  }

  // Mark the current item in both the desktop navigation and mobile drawer.
  function markActiveNav() {
    var here = stripRoot(normPath(location.pathname))
    // is_home() puts this class on every home page, whatever pagination_dir is.
    var onHome = document.body.classList.contains('toybox-home')
    document.querySelectorAll('#nav .site-page, #sidebar-menus .site-page').forEach(function(a) {
      a.classList.remove('pixel-active')
      a.removeAttribute('aria-current')
      // 跳过站外链接，避免外站路径误命中本站路径（如外链 /about 撞本站 /about）
      var lp = stripRoot(internalPathForLink(a))
      if (!lp) return
      // 首页项只认首页本身；其他项精确匹配或命中子路径（如 /archives/page/2 命中 /archives）
      var active = lp === '/' ? onHome || here === '/' : lp === here || here.indexOf(lp + '/') === 0
      if (active) {
        a.classList.add('pixel-active')
        // Screen readers hear the exact page as the current page and a section above it as the current item.
        a.setAttribute('aria-current', lp === here ? 'page' : 'true')
      }
    })
  }

  // Cross-document view transitions (cartridge-tokens.css): leaving the home rack for a post, the opened
  // cartridge's cover becomes the post's sleeve. With the theme's motion switch off, pages swap at once.
  var namedCover = null
  var lastLinkHref = ''

  function nameCover(el, name) {
    if (namedCover && namedCover !== el) namedCover.style.removeProperty('view-transition-name')
    namedCover = el || null
    if (namedCover) namedCover.style.setProperty('view-transition-name', name)
  }

  // One page, whatever the index.html / trailing slash spelling of its path. None for a #fragment, which opens
  // the page scrolled away from its sleeve.
  function pageKey(url) {
    try {
      var parsed = new URL(url, location.href)
      return parsed.hash ? '' : parsed.origin + normPath(parsed.pathname) + parsed.search
    } catch (error) {
      return ''
    }
  }

  // The image cover of the rack cartridge that links to url. Colour covers have no sleeve to turn into.
  function coverFor(url) {
    var target = url ? pageKey(url) : ''
    if (!target) return null
    var links = document.querySelectorAll('#recent-posts .toybox-card-track > .recent-post-item a.article-title')
    for (var index = 0; index < links.length; index++) {
      if (pageKey(links[index].href) === target) return links[index].closest('.recent-post-item').querySelector('.post_cover img.post-bg')
    }
    return null
  }

  function onPageSwap(event) {
    nameCover(null)
    var transition = event.viewTransition
    if (!transition) return
    if (readAnimationOff()) {
      // Skipping rejects the transition's ready promise, which nothing else waits on: handle it here so
      // every navigation does not log an uncaught AbortError.
      transition.ready.catch(function() {})
      transition.skipTransition()
      return
    }
    var body = document.body
    if (body.classList.contains('toybox-post')) {
      // Leaving a post: its sleeve (named in CSS) may be scrolled out of view, so it does not fly anywhere.
      nameCover(document.querySelector('#post-info .pixel-article-sleeve-art'), 'none')
      return
    }
    if (!body.classList.contains('toybox-home')) return
    var activation = event.activation
    var type = activation ? activation.navigationType : 'push'
    // Only a new visit opens a post at its top. Back/forward and reloads restore wherever it was scrolled to,
    // so the sleeve may be far off screen and the cover would fly away.
    if (type !== 'push' && type !== 'replace') return
    var destination = activation && activation.entry && activation.entry.url
    if (destination && !pageKey(destination)) return
    var cover = coverFor(destination)
    // Without an activation (or after a redirect changed the address), the link this tab followed stands in.
    if (!cover && type === 'push') cover = coverFor(lastLinkHref)
    nameCover(cover, 'toybox-cover')
  }

  // Where a plain click is about to navigate, for pageswap events that report no destination or a redirected one.
  function rememberLink(event) {
    var link = event.target && event.target.closest && event.target.closest('a[href]')
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (!link.target || link.target === '_self') lastLinkHref = link.href
  }

  if ('onpageswap' in window) {
    document.addEventListener('click', rememberLink)
    window.addEventListener('pageswap', onPageSwap)
    // A page restored from the back/forward cache drops the name and the click it left with.
    window.addEventListener('pageshow', function(event) {
      if (!event.persisted) return
      nameCover(null)
      lastLinkHref = ''
    })
  }

  function enhancePixelUi() {
    enhanceToyboxHome()
    markCoverFallbacks()
    decorateArticleMedia()
    setupReadingProgress()
    applyClearedState()
    bindClearedStorage()
    syncBtn()
    syncGamepadKeysBtn()
    setupSpriteTest()
    markActiveNav()
    if (window.ToyboxSave) window.ToyboxSave.refresh()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', enhancePixelUi)
  } else {
    enhancePixelUi()
  }

  document.addEventListener('toybox:locale-change', function() {
    applyClearedState()
    syncBtn()
  })
})()
