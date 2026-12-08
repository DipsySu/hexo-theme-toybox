;(function () {
  'use strict'

  var H = 64
  var S = 3
  var MAX_DT = 0.08
  // Thirty steps a second are plenty for 3 px art; tick() still scales by dt,
  // so the scene moves at the same speed on any display.
  var FRAME_INTERVAL = 1000 / 30
  var PAC_SPEED = 18
  var GHOST_SPEED = 9
  var PEBBLE_SPEED = 6
  var DOT_GAP = 14
  var reducedQuery = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)')
  // 之前硬编码 false，导致页脚吃豆人永远忽略系统“减弱动态效果”偏好。
  var reduceMotion = !!(reducedQuery && reducedQuery.matches)
  var inView = false
  var canvas = document.createElement('canvas')
  canvas.id = 'pacman-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'display:block;width:100%;height:' + H + 'px;pointer-events:none;image-rendering:pixelated;'

  var ctx = canvas.getContext('2d')
  var GY = H - 10

  // The canvas's CSS width and the device pixels behind each CSS pixel. The
  // backing store is their product, so the art keeps its shape at any footer
  // width or screen density; unit is device pixels per art pixel.
  var viewW = 0
  var ratio = 1
  var unit = S

  // colors
  var YELLOW  = '#facc15'
  var YDARK   = '#ca8a04'
  var DOTCOL  = '#f4d76b'
  var GCOLS   = [['#f87171','#fca5a5'],['#60a5fa','#93c5fd'],['#f9a8d4','#fbcfe8'],['#6ee7b7','#a7f3d0']]
  var GROUND  = '#b98b5f'
  var PEBCOL  = '#d8b67a'

  // dots
  var dots = []
  var eatenCount = 0
  function initDots() {
    dots = []
    eatenCount = 0
    for (var x = DOT_GAP; x < viewW / S; x += DOT_GAP) dots.push({ x: x, eaten: false })
  }

  // ghosts
  var PAC_R   = 5
  var GHOST_W = 9
  var GHOST_H = 11
  // Ghost body as [left, width] per row in art pixels, shared by every frame.
  var GHOST_ROWS = [[2, 5], [1, 7], [0, 9], [0, 9], [0, 9], [0, 9], [0, 9], [0, 9], [0, 9]]
  var ghosts  = GCOLS.map(function(pal, i) { return { x: 80 + i * 36, pal: pal, dir: 1, wobble: i * 18 } })

  // pac
  var pac   = { x: 10, dir: 1 }
  var mouth = 0
  var elapsed = 0
  var lastTime = 0
  var frameId = 0
  var fitFrameId = 0

  // pebbles
  var pebbles = []
  function initPebbles() {
    pebbles = []
    for (var i = 0; i < 14; i++) {
      pebbles.push({
        x: Math.random() * (viewW / S) | 0,
        y: GY / S + 1 + (Math.random() * 2 | 0),
        w: 1 + (Math.random() * 2 | 0)
      })
    }
  }

  // Follow a new width without restarting the scene: eaten dots stay eaten, the
  // row only grows or shrinks at its far end and the pebbles stretch with it.
  function fitScene(oldW) {
    var W = viewW / S
    if (!oldW) {
      initDots()
      initPebbles()
      return
    }
    while (dots.length && dots[dots.length - 1].x >= W) {
      if (dots.pop().eaten) eatenCount--
    }
    for (var x = dots.length ? dots[dots.length - 1].x + DOT_GAP : DOT_GAP; x < W; x += DOT_GAP) dots.push({ x: x, eaten: false })
    if (eatenCount === dots.length) initDots()
    for (var k = 0; k < pebbles.length; k++) pebbles[k].x = pebbles[k].x * W / oldW
    pac.x = Math.max(PAC_R + 2, Math.min(pac.x, W - PAC_R - 2))
  }

  // Measure the canvas itself once it sits in the footer: the footer is
  // narrower than the viewport. Only a new width or density resizes it, so a
  // phone's collapsing address bar leaves the scene alone, and a canvas that
  // collection views hide keeps its last size.
  function fit() {
    var parent = canvas.parentNode
    var width = canvas.clientWidth || (!viewW && parent && parent.clientWidth) || 0
    var nextRatio = Math.min(window.devicePixelRatio || 1, 2)
    if (!width || (width === viewW && nextRatio === ratio)) return false
    var oldW = viewW / S
    viewW = width
    ratio = nextRatio
    unit = S * ratio
    canvas.width = Math.round(viewW * ratio)
    canvas.height = Math.round(H * ratio)
    ctx.imageSmoothingEnabled = false
    fitScene(oldW)
    return true
  }

  function scheduleFit() {
    if (fitFrameId) return
    fitFrameId = requestAnimationFrame(function() {
      fitFrameId = 0
      // 换尺寸会清空画布：仅当页脚在视口内且动效未手动关闭时才补画，避免屏幕外/关闭态留下一帧
      if (fit() && inView && !isAnimationOff()) draw()
    })
  }

  // The motion toggle's stored choice: 'off', 'on' (overrides reduced motion) or null.
  function motionPreference() {
    try {
      return window.localStorage.getItem('pixelAnim')
    } catch (err) {
      return null
    }
  }

  function isAnimationOff() {
    return motionPreference() === 'off'
  }
  // 缓存“动效已关闭”状态，避免 loop 每帧同步读 localStorage（事件驱动的调用仍直接读，始终最新）
  var animationOff = isAnimationOff()

  // Fill a block given in art pixels on whole device pixels. Rounding both
  // edges lets neighbouring blocks meet exactly at densities such as 1.25.
  function block(x, y, w, h) {
    var left = Math.round(x * unit)
    var top = Math.round(y * unit)
    ctx.fillRect(left, top, Math.round((x + w) * unit) - left, Math.round((y + h) * unit) - top)
  }

  function drawGhost(gx, gy, pal, eyeDir) {
    ctx.fillStyle = pal[0]
    for (var r = 0; r < GHOST_ROWS.length; r++) {
      block(gx + GHOST_ROWS[r][0], gy + r, GHOST_ROWS[r][1], 1)
    }
    block(gx + 0, gy + 9, 2, 2)
    block(gx + 3, gy + 9, 3, 2)
    block(gx + 7, gy + 9, 2, 2)
    ctx.fillStyle = '#fff'
    block(gx + 2, gy + 2, 2, 3)
    block(gx + 5, gy + 2, 2, 3)
    ctx.fillStyle = '#1e3a8a'
    var po = eyeDir === 1 ? 1 : 0
    block(gx + 2 + po, gy + 3, 1, 1)
    block(gx + 5 + po, gy + 3, 1, 1)
  }

  function drawPac(cx, cy, r, m, dir) {
    var x = Math.round(cx * unit)
    var y = Math.round(cy * unit)
    var sp = m * 0.15
    // Sweep the body clockwise from lip to lip, the long way round, whichever
    // way he faces; the old anticlockwise sweep facing left filled only the mouth.
    var face = dir === 1 ? 0 : Math.PI
    ctx.fillStyle = YELLOW
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.arc(x, y, r * unit, face + sp, face + Math.PI * 2 - sp)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = YDARK
    block(dir === 1 ? cx - 1 : cx + 1, cy - r + 1, 1, 1)
  }

  function tick(dt) {
    elapsed += dt
    var mouthFrame = Math.floor(elapsed * 8) % 12
    mouth = mouthFrame < 6 ? mouthFrame : 11 - mouthFrame

    var W = viewW / S
    pac.x += pac.dir * PAC_SPEED * dt
    if (pac.x >= W - PAC_R - 2) pac.dir = -1
    if (pac.x <= PAC_R + 2)     pac.dir =  1

    for (var i = 0; i < dots.length; i++) {
      if (!dots[i].eaten && Math.abs(dots[i].x - pac.x) < PAC_R) {
        dots[i].eaten = true
        eatenCount++
      }
    }
    if (dots.length && eatenCount === dots.length) initDots()

    for (var j = 0; j < ghosts.length; j++) {
      var g = ghosts[j]
      var diff = pac.x - GHOST_W / 2 - g.x
      var ghostStep = GHOST_SPEED * dt
      if (Math.abs(diff) > ghostStep) {
        g.x += diff > 0 ? ghostStep : -ghostStep
        g.dir = diff > 0 ? 1 : 0
      }
    }

    for (var k = 0; k < pebbles.length; k++) {
      pebbles[k].x -= PEBBLE_SPEED * dt
      if (pebbles[k].x < -4) pebbles[k].x = W + (Math.random() * 40 | 0)
    }
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    ctx.fillStyle = GROUND
    block(0, GY / S, viewW / S, 2 / S)

    ctx.fillStyle = PEBCOL
    for (var k = 0; k < pebbles.length; k++) {
      block(pebbles[k].x | 0, pebbles[k].y, pebbles[k].w, 1)
    }

    ctx.fillStyle = DOTCOL
    var blinkOff = Math.floor(elapsed * 2) % 2 === 0
    for (var i = 0; i < dots.length; i++) {
      if (dots[i].eaten) continue
      var big = i % 5 === 0
      if (big && blinkOff) continue
      var r = big ? 2 : 1
      block(Math.round(dots[i].x - r / 2), GY / S - 1 - r, r, r)
    }

    var ghostY = GY / S - GHOST_H - 1
    for (var j = 0; j < ghosts.length; j++) {
      var g = ghosts[j]
      var wy = Math.sin(elapsed * 4 + g.wobble) * 1.5 | 0
      drawGhost(g.x | 0, ghostY + wy, g.pal, g.dir)
    }

    drawPac(pac.x | 0, GY / S - PAC_R - 1, PAC_R, mouth, pac.dir)
  }

  function loop(now) {
    if (animationOff) {
      frameId = 0
      return stop()
    }
    frameId = requestAnimationFrame(loop)
    if (lastTime && now - lastTime < FRAME_INTERVAL - 1) return
    tick(lastTime ? Math.min((now - lastTime) / 1000, MAX_DT) : 0)
    lastTime = now
    draw()
  }

  function start() {
    if (frameId || document.hidden || isAnimationOff()) return
    lastTime = 0
    frameId = requestAnimationFrame(loop)
  }

  function stop() {
    if (frameId) cancelAnimationFrame(frameId)
    frameId = 0
    lastTime = 0
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }

  // 是否应当循环动画：手动关闭 → 否；系统减弱动态且未手动开启 → 否（只画静态帧）；否则 → 是
  function shouldAnimate() {
    var preference = motionPreference()
    return preference !== 'off' && (!reduceMotion || preference === 'on')
  }

  // 仅当页脚进入视口且应当动画时才启动循环（start 自己跳过隐藏的标签页）
  function maybeStart() {
    if (shouldAnimate() && inView) start()
  }

  // 进入视口时按状态决定动/静/空；离开视口立即停，避免读正文时页脚在屏幕外空跑 RAF
  function applyViewportState() {
    if (!inView) { stop(); return }
    if (shouldAnimate()) maybeStart()
    else if (!isAnimationOff()) draw()  // 减弱动态：画一帧静态画面
    else stop()                          // 已关闭：留空
  }

  // The toggle in another tab or the system setting changed: read both again.
  // A loop that should keep running is left alone, so the footer never blinks.
  function resync() {
    reduceMotion = !!(reducedQuery && reducedQuery.matches)
    animationOff = isAnimationOff()
    if (!shouldAnimate()) stop()
    applyViewportState()
  }

  function handleVisibilityChange() {
    if (document.hidden) stop()
    else applyViewportState()
  }

  function setupObserver() {
    if (typeof IntersectionObserver === 'undefined') {
      // 老浏览器降级：退回“可见即按状态运行”的旧行为
      inView = true
      applyViewportState()
      return
    }
    var io = new IntersectionObserver(function(entries) {
      inView = entries[entries.length - 1].isIntersecting
      applyViewportState()
    }, { threshold: 0 })
    io.observe(canvas)
  }

  // Zoom or a move to another screen changes devicePixelRatio without
  // resizing the footer, and older browsers have no ResizeObserver.
  window.addEventListener('resize', scheduleFit)
  window.addEventListener('pixel-animation-toggle', function(e) {
    animationOff = !(e.detail && e.detail.enabled)
    if (e.detail && e.detail.enabled) maybeStart()
    else stop()
  })
  window.addEventListener('storage', function(event) {
    if (event.key === 'pixelAnim' || event.key === null) resync()
  })
  if (reducedQuery && reducedQuery.addEventListener) reducedQuery.addEventListener('change', resync)
  else if (reducedQuery && reducedQuery.addListener) reducedQuery.addListener(resync)
  document.addEventListener('visibilitychange', handleVisibilityChange)

  // 挂载到 footer（404 页没有 footer 时退回 body），量好尺寸再开始观察视口
  function init() {
    var footer = document.getElementById('footer') || document.querySelector('footer') || document.body
    footer.appendChild(canvas)
    fit()
    // The aside or a scrollbar can change the footer width without a window resize.
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(scheduleFit).observe(canvas)
    setupObserver()
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init)
  else init()
})()
