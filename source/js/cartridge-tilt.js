(function() {
  'use strict'

  if (window.toyboxTiltReady || !window.matchMedia) return
  window.toyboxTiltReady = true

  var pointer = window.matchMedia('(hover: hover) and (pointer: fine)')
  var motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  var active = null
  var bounds = null
  var point = null
  var frame = 0
  var animationEnabled = true
  var properties = ['--tilt-x', '--tilt-y', '--foil-x', '--foil-y']
  // A cartridge keeps its 3D layer this long after the pointer leaves: past its settle transition, and long
  // enough that sweeping back over it does not rebuild the layer.
  var RELEASE_DELAY = 600
  // The tilt fades out over this distance from the Ⓐ button or arrow, and is gone over it.
  var CONTROL_RAMP = 32
  var settling = []
  try { animationEnabled = window.localStorage.getItem('pixelAnim') !== 'off' } catch (error) {}

  function allowed() {
    var body = document.body
    return pointer.matches && !motion.matches && animationEnabled && !document.hidden && body &&
      body.classList.contains('toybox-home') && !body.classList.contains('toybox-paper') &&
      !body.classList.contains('toybox-page-leaving') && !body.classList.contains('toybox-page-entering')
  }

  function cancelRelease(card) {
    settling = settling.filter(function(entry) {
      if (entry.card !== card) return true
      window.clearTimeout(entry.timer)
      return false
    })
  }

  function scheduleRelease(card) {
    cancelRelease(card)
    var entry = { card: card }
    entry.timer = window.setTimeout(function() {
      settling.splice(settling.indexOf(entry), 1)
      card.classList.remove('toybox-tilt-ready')
    }, RELEASE_DELAY)
    settling.push(entry)
  }

  // Reading a computed value applies the element's pending style changes now.
  function applyStyle(el) {
    return window.getComputedStyle ? window.getComputedStyle(el).transform : ''
  }

  // Drops a tilt with no transition, for changes that must not animate: motion turned off, the tab hidden,
  // the page swapped.
  function flatten(card) {
    card.style.setProperty('transition', 'none')
    card.classList.remove('is-tilting', 'toybox-tilt-ready')
    properties.forEach(function(name) { card.style.removeProperty(name) })
    applyStyle(card)
    card.style.removeProperty('transition')
  }

  // A soft reset lets the cartridge settle back over its transition; a hard one (`true`) flattens it, and
  // every cartridge still settling, at once.
  function reset(hard) {
    if (frame) window.cancelAnimationFrame(frame)
    frame = 0
    var card = active
    active = null
    bounds = null
    point = null
    if (hard === true) {
      settling.forEach(function(entry) {
        window.clearTimeout(entry.timer)
        flatten(entry.card)
      })
      settling = []
      if (card) flatten(card)
      return
    }
    if (!card) return
    card.classList.remove('is-tilting')
    properties.forEach(function(name) { card.style.removeProperty(name) })
    scheduleRelease(card)
  }

  function cardFor(target) {
    return target && target.closest && target.closest('.toybox-card-track > .recent-post-item')
  }

  // The card's untransformed footprint in viewport coordinates, not the tilted card's changing hit box.
  function measure(card) {
    var parent = card.offsetParent
    if (!parent) return null
    var parentBounds = parent.getBoundingClientRect()
    var box = { left: parentBounds.left + card.offsetLeft, top: parentBounds.top + card.offsetTop,
      width: card.offsetWidth, height: card.offsetHeight }
    return box.width && box.height ? box : null
  }

  function inside(x, y) {
    return !!bounds && x >= bounds.left && x < bounds.left + bounds.width && y >= bounds.top && y < bounds.top + bounds.height
  }

  // Where the card's visible Ⓐ button or arrow rests, in the card's own untransformed coordinates.
  function controlBox(card) {
    var el = card.querySelector(card.classList.contains('toybox-featured') ? '.toybox-open-button' : '.toybox-card-arrow')
    if (!el || !el.offsetWidth) return null
    var box = { left: 0, top: 0, width: el.offsetWidth, height: el.offsetHeight }
    while (el && el !== card) {
      box.left += el.offsetLeft
      box.top += el.offsetTop
      el = el.offsetParent
      if (el) { box.left += el.clientLeft; box.top += el.clientTop }
    }
    return el === card ? box : null
  }

  // 1 away from the controls, falling to 0 over them. The hovered edge turns away from the pointer, and on a
  // control that would slide its lower edge (up to 18px at the corners) out from under a click.
  function tiltStrength(card, x, y) {
    var box = controlBox(card)
    if (!box) return 1
    var dx = Math.max(box.left - x, 0, x - box.left - box.width)
    var dy = Math.max(box.top - y, 0, y - box.top - box.height)
    return Math.min(1, Math.sqrt(dx * dx + dy * dy) / CONTROL_RAMP)
  }

  function render() {
    frame = 0
    if (!active || !active.isConnected || !allowed()) { reset(true); return }
    // Measured every frame, before the writes below: switching the selection resizes cartridges.
    bounds = measure(active) || bounds
    var strength = tiltStrength(active, point.x - bounds.left, point.y - bounds.top)
    var x = Math.max(0, Math.min(1, (point.x - bounds.left) / bounds.width))
    var y = Math.max(0, Math.min(1, (point.y - bounds.top) / bounds.height))
    active.style.setProperty('--tilt-x', ((0.5 - y) * 14 * strength).toFixed(2) + 'deg')
    active.style.setProperty('--tilt-y', ((x - 0.5) * 18 * strength).toFixed(2) + 'deg')
    active.style.setProperty('--foil-x', (x * 100).toFixed(2) + '%')
    active.style.setProperty('--foil-y', (y * 100).toFixed(2) + '%')
  }

  function move(event) {
    if (event.pointerType !== 'mouse' || !allowed()) { reset(true); return }
    // The exposed card wins in an overlap. Keep the old card only over a gap left by its tilted edge.
    var card = cardFor(event.target) || (active && inside(event.clientX, event.clientY) ? active : null)
    if (!card) { reset(); return }
    if (card !== active) {
      reset()
      var box = measure(card)
      if (!box) return
      cancelRelease(card)
      active = card
      bounds = box
      active.classList.add('toybox-tilt-ready', 'is-tilting')
    }
    point = { x: event.clientX, y: event.clientY }
    if (!frame) frame = window.requestAnimationFrame(render)
  }

  function leave(event) {
    if (!active || active.contains(event.relatedTarget)) return
    if (event.relatedTarget && !cardFor(event.relatedTarget) && inside(event.clientX, event.clientY)) return
    reset()
  }

  function settle() { reset() }
  function stop() { reset(true) }

  // Delegation also covers cartridges inserted by the existing AJAX paginator.
  document.addEventListener('pointerover', move, { passive: true })
  document.addEventListener('pointermove', move, { passive: true })
  document.addEventListener('pointerout', leave, { passive: true })
  document.addEventListener('pointercancel', stop, { passive: true })
  document.addEventListener('pointerdown', function(event) {
    if (event.pointerType !== 'mouse' || !active || !active.contains(event.target)) reset()
  }, { passive: true })
  document.addEventListener('keydown', settle)
  document.addEventListener('scroll', settle, { passive: true, capture: true })
  document.addEventListener('visibilitychange', stop)
  document.addEventListener('toybox:page-arrived', stop)
  // Flat before a view transition captures the page.
  window.addEventListener('pageswap', stop)
  window.addEventListener('blur', settle)
  window.addEventListener('resize', settle)
  window.addEventListener('pixel-animation-toggle', function(event) {
    animationEnabled = !event.detail || event.detail.enabled !== false
    stop()
  })
  window.addEventListener('storage', function(event) {
    if (event.key === 'pixelAnim' || event.key === null) {
      animationEnabled = event.newValue !== 'off'
      stop()
    }
  })
  function watchMedia(query) {
    if (query.addEventListener) query.addEventListener('change', stop)
    else if (query.addListener) query.addListener(stop)
  }
  watchMedia(pointer)
  watchMedia(motion)
})()
