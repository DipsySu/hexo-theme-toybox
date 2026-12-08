// iOS Safari applies :active only while some touchstart listener exists; this empty one gives taps their
// pressed look, which stands in for the hover looks that are gated to (hover: hover).
document.addEventListener('touchstart', () => {}, { passive: true })

document.addEventListener('DOMContentLoaded', function () {
  let headerContentWidth, $nav
  let mobileSidebarOpen = false

  const adjustMenu = init => {
    if (init) {
      const childrenWidth = ele => Array.from(ele.children).reduce((width, child) => width + child.offsetWidth, 0)
      headerContentWidth = childrenWidth(document.querySelector('#blog-info > a')) + childrenWidth(document.getElementById('menus'))
      $nav = document.getElementById('nav')
    }
    $nav.classList.toggle('hide-menu', window.innerWidth <= 768 || headerContentWidth > $nav.offsetWidth - 120)
  }

  // Mobile drawer: the state lives in classes (sidebar.styl animates them). The
  // hamburger is a disclosure button; focus moves into the drawer on open and
  // back to the button when the drawer closes around it.
  const $toggleMenu = document.querySelector('#toggle-menu button')
  const sidebarFn = {
    open: () => {
      const $body = document.body
      const scrollbar = window.innerWidth - $body.clientWidth
      if (scrollbar) $body.style.paddingRight = scrollbar + 'px'
      $body.style.overflow = 'hidden'
      document.getElementById('menu-mask').classList.add('is-open')
      document.getElementById('sidebar-menus').classList.add('open')
      $toggleMenu.setAttribute('aria-expanded', 'true')
      mobileSidebarOpen = true
      const firstLink = document.querySelector('#sidebar-menus a[href]')
      firstLink && firstLink.focus({ preventScroll: true })
    },
    close: (restoreFocus = false) => {
      const $body = document.body
      const $menus = document.getElementById('sidebar-menus')
      $body.style.overflow = ''
      $body.style.paddingRight = ''
      document.getElementById('menu-mask').classList.remove('is-open')
      $menus.classList.remove('open')
      $toggleMenu.setAttribute('aria-expanded', 'false')
      mobileSidebarOpen = false
      if (restoreFocus || $menus.contains(document.activeElement)) $toggleMenu.focus({ preventScroll: true })
    }
  }

  /**
   * 代碼
   * 只適用於Hexo默認的代碼渲染
   */
  const addHighlightTool = function () {
    const highLight = GLOBAL_CONFIG.highlight
    if (!highLight) return

    const { highlightCopy, highlightLang, highlightHeightLimit, plugin } = highLight
    const isHighlightShrink = GLOBAL_CONFIG_SITE.isHighlightShrink
    const isShowTool = highlightCopy || highlightLang || isHighlightShrink !== undefined
    const $figureHighlight = plugin === 'highlightjs' ? document.querySelectorAll('figure.highlight') : document.querySelectorAll('pre[class*="language-"]')

    if (!((isShowTool || highlightHeightLimit) && $figureHighlight.length)) return

    const isPrismjs = plugin === 'prismjs'
    const highlightShrinkClass = isHighlightShrink === true ? 'closed' : ''
    const highlightShrinkEle = isHighlightShrink !== undefined ? `<button type="button" class="fas fa-angle-down expand ${highlightShrinkClass}" aria-label="展开或收起代码" title="展开或收起代码" data-toybox-i18n-title="post.toggleCode" data-toybox-i18n-aria="post.toggleCode" aria-expanded="${isHighlightShrink !== true}"></button>` : ''
    const highlightCopyEle = highlightCopy ? '<div class="copy-notice" role="status"></div><button type="button" class="fas fa-copy copy-button" aria-label="复制代码" title="复制代码" data-toybox-i18n-title="post.copyCode" data-toybox-i18n-aria="post.copyCode"></button>' : ''

    // Copy feedback says "copied" only when the copy worked: the clipboard API
    // first, execCommand as the fallback. The notice is emptied and refilled on
    // the next frame so screen readers announce a repeat, each click restarts
    // its timer, and the text follows the language picker.
    const copyCode = $figure => {
      const node = $figure.querySelector(isPrismjs ? 'pre code' : 'table .code pre')
      if (!node) return Promise.resolve(false)
      // copy-true (highlight.styl) renders collapsed code while it is read.
      const whileShown = read => {
        $figure.classList.add('copy-true')
        try { return read() } finally { $figure.classList.remove('copy-true') }
      }
      const execCopy = () => whileShown(() => {
        const selection = window.getSelection()
        const range = document.createRange()
        range.selectNodeContents(node)
        selection.removeAllRanges()
        selection.addRange(range)
        let ok = false
        try { ok = document.execCommand('copy') } catch (error) {}
        selection.removeAllRanges()
        return ok
      })
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(whileShown(() => node.innerText)).then(() => true, execCopy)
      }
      return Promise.resolve(execCopy())
    }

    const showCopyNotice = (notice, ok) => {
      const settings = window.ToyboxSettings
      const text = settings ? settings.t(ok ? 'post.copied' : 'post.copyFailed') : GLOBAL_CONFIG.copy[ok ? 'success' : 'noSupport']
      clearTimeout(notice.toyboxTimer)
      notice.textContent = ''
      window.requestAnimationFrame(() => {
        notice.textContent = text
        notice.style.opacity = 1
      })
      notice.toyboxTimer = setTimeout(() => { notice.style.opacity = 0 }, ok ? 1200 : 2400)
    }

    // click events
    const highlightCopyFn = (ele, button) => {
      copyCode(ele.parentNode).then(ok => showCopyNotice(button.previousElementSibling, ok))
    }

    const highlightShrinkFn = (ele) => {
      const $nextEle = [...ele.parentNode.children].slice(1)
      ele.firstChild.classList.toggle('closed')
      ele.firstChild.setAttribute('aria-expanded', String(!ele.firstChild.classList.contains('closed')))
      if (btf.isHidden($nextEle[$nextEle.length - 1])) {
        $nextEle.forEach(e => { e.style.display = 'block' })
      } else {
        $nextEle.forEach(e => { e.style.display = 'none' })
      }
    }

    const highlightToolsFn = function (e) {
      const $target = e.target.classList
      if ($target.contains('expand')) highlightShrinkFn(this)
      else if ($target.contains('copy-button')) highlightCopyFn(this, e.target)
    }

    const expandCode = function () {
      this.setAttribute('aria-expanded', String(this.classList.toggle('expand-done')))
    }

    function createEle (lang, item, service, isTall) {
      const fragment = document.createDocumentFragment()

      if (isShowTool) {
        const hlTools = document.createElement('div')
        hlTools.className = `highlight-tools ${highlightShrinkClass}`
        hlTools.innerHTML = highlightShrinkEle + lang + highlightCopyEle
        hlTools.addEventListener('click', highlightToolsFn)
        fragment.appendChild(hlTools)
      }

      if (isTall) {
        const ele = document.createElement('button')
        ele.className = 'code-expand-btn'
        ele.setAttribute('type', 'button')
        ele.setAttribute('aria-expanded', 'false')
        ele.setAttribute('aria-label', '展开完整代码')
        ele.setAttribute('title', '展开完整代码')
        ele.setAttribute('data-toybox-i18n-aria', 'post.expandCode')
        ele.setAttribute('data-toybox-i18n-title', 'post.expandCode')
        ele.innerHTML = '<i class="fas fa-angle-double-down" aria-hidden="true"></i>'
        ele.addEventListener('click', expandCode)
        fragment.appendChild(ele)
      }

      if (service === 'hl') {
        item.insertBefore(fragment, item.firstChild)
      } else {
        item.parentNode.insertBefore(fragment, item)
      }
    }

    // Writes, one read pass, writes: alternating reads and insertions forced a
    // layout per code block. Prism blocks are measured once wrapped, as the
    // wrapper's styles drop the bare pre's padding and border.
    if (isPrismjs) $figureHighlight.forEach(item => btf.wrap(item, 'figure', { class: 'highlight' }))
    const isTall = highlightHeightLimit ? Array.from($figureHighlight, item => item.offsetHeight > highlightHeightLimit + 30) : []
    $figureHighlight.forEach((item, index) => {
      let langName = isPrismjs ? item.getAttribute('data-language') || 'Code' : item.getAttribute('class').split(' ')[1]
      if (!isPrismjs && (langName === 'plain' || langName === undefined)) langName = 'Code'
      createEle(highlightLang ? `<div class="code-lang">${langName}</div>` : '', item, isPrismjs ? undefined : 'hl', isTall[index])
    })
  }

  /**
   * PhotoFigcaption
   */
  function addPhotoFigcaption () {
    document.querySelectorAll('#article-container img').forEach(function (item) {
      const altValue = item.title || item.alt
      if (altValue) {
        const ele = document.createElement('div')
        ele.className = 'img-alt is-center'
        ele.textContent = altValue
        item.parentNode.insertBefore(ele, item.nextSibling)
      }
    })
  }

  /**
   * rightside scroll percent
   */
  const rightsideScrollPercent = perNum => {
    const $goUp = document.getElementById('go-up')
    if (perNum < 95) {
      const $percent = $goUp.querySelector('.scroll-percent')
      $goUp.classList.add('show-percent')
      if ($percent.textContent !== String(perNum)) $percent.textContent = perNum
    } else {
      $goUp.classList.remove('show-percent')
    }
  }

  /**
   * 滾動處理
   */
  const scrollFn = function () {
    const $rightside = document.getElementById('rightside')
    const innerHeight = window.innerHeight + 56
    const $header = document.getElementById('page-header')
    const isShowPercent = GLOBAL_CONFIG.percent.rightside

    // A page too short to scroll shows its controls for good, without a scroll listener.
    if (document.body.scrollHeight <= innerHeight) {
      $rightside.classList.add('is-shown', 'is-pinned')
      return
    }

    // classList.toggle(name, force) leaves the DOM alone when the state is unchanged.
    const scrollTask = btf.throttle(() => {
      // read layout once, before any write in this tick
      const currentTop = window.scrollY || document.documentElement.scrollTop
      const isShort = document.body.scrollHeight <= innerHeight
      const perNum = isShowPercent && btf.getScrollPercent(currentTop, document.body)
      // Style hook only: CSS pins the header (or leaves it in the flow) from the first frame.
      $header.classList.toggle('nav-fixed', currentTop > 56)
      $rightside.classList.toggle('is-shown', currentTop > 56 || isShort)
      isShowPercent && rightsideScrollPercent(perNum)
    }, 200)

    window.addEventListener('scroll', scrollTask)
  }

  /**
  * toc,anchor
  */
  const scrollFnToDo = function () {
    const isAnchor = GLOBAL_CONFIG.isAnchor
    const $article = document.getElementById('article-container')
    const $cardTocLayout = document.getElementById('card-toc')
    const $cardToc = $cardTocLayout && $cardTocLayout.querySelector('.toc-content')
    // Defensive: a custom layout can set isToc without rendering #card-toc
    const isToc = GLOBAL_CONFIG_SITE.isToc && !!$cardToc

    if (!($article && (isToc || isAnchor))) return

    let $tocLink, autoScrollToc, $tocPercentage, isExpand

    if (isToc) {
      $tocLink = $cardToc.querySelectorAll('.toc-link')
      $tocPercentage = $cardTocLayout.querySelector('.toc-percentage')
      isExpand = $cardToc.classList.contains('is-expand')

      // The reading toolbar's button opens the panel; on short screens, where the toolbar scrolls
      // away, the rightside one stands in (toybox-theme.css).
      const tocButtons = () => document.querySelectorAll('[data-reader-action="toc"], #mobile-toc-button')
      const $mobileTocButton = document.getElementById('mobile-toc-button')
      if ($mobileTocButton) {
        $mobileTocButton.setAttribute('aria-controls', 'card-toc')
        $mobileTocButton.setAttribute('aria-expanded', 'false')
      }

      // body.toybox-toc-open moves #rightside out of the panel's corner (rightside.styl).
      // The overlay's fades are declared on is-open and is-closing (toybox-theme.css), not on
      // the closed state, so crossing the 900px breakpoint plays neither. is-closing is
      // dropped once the fade out is over.
      let closingTimer = 0
      const endClosing = () => {
        clearTimeout(closingTimer)
        $cardTocLayout.classList.remove('is-closing')
      }
      // The longest transition including its delay, in ms (computed times are in seconds).
      const transitionMs = () => {
        const style = window.getComputedStyle($cardTocLayout)
        const delays = style.transitionDelay.split(',')
        return Math.max(0, ...style.transitionDuration.split(',').map((time, i) => (parseFloat(time) + parseFloat(delays[i % delays.length])) * 1000))
      }

      window.mobileToc = {
        open: (trigger) => {
          endClosing()
          $cardTocLayout.classList.add('is-open')
          document.body.classList.add('toybox-toc-open')
          window.mobileToc.trigger = trigger
          tocButtons().forEach(button => button.setAttribute('aria-expanded', 'true'))
          // Open on the current section: the box is not followed while the panel is closed.
          const link = $cardToc.querySelector('.toc-link.active') || $cardToc.querySelector('.toc-link')
          if (link) {
            autoScrollToc(link, 'auto')
            link.focus({ preventScroll: true })
          }
        },
        close: (restoreFocus = false) => {
          // Read before the classes change: where a viewport meta applies (Android Chromium), reading innerWidth
          // updates style, which would settle the bare closed state, with no transition, before is-closing adds the fade.
          const fade = $cardTocLayout.classList.contains('is-open') && window.innerWidth <= 900
          $cardTocLayout.classList.remove('is-open')
          if (fade) {
            $cardTocLayout.classList.add('is-closing')
            clearTimeout(closingTimer)
            closingTimer = setTimeout(endClosing, transitionMs() + 50)
          }
          document.body.classList.remove('toybox-toc-open')
          tocButtons().forEach(button => button.setAttribute('aria-expanded', 'false'))
          if (restoreFocus && window.mobileToc.trigger) window.mobileToc.trigger.focus({ preventScroll: true })
        }
      }

      // A smooth jump is aimed once, at the click, and lazy images that load on the way push the heading past that
      // point: scroll anchoring leaves a scroll in progress alone. Once the scroll ends the heading is set back at its
      // offset at once, three times at most, until the reader scrolls, taps, clicks or presses a key.
      const AIM_INTERRUPTS = ['wheel', 'touchstart', 'pointerdown', 'keydown']
      let stopAiming = () => {}
      const reAim = (heading, offset) => {
        let tries = 0
        let timer = 0
        const stop = () => {
          clearTimeout(timer)
          window.removeEventListener('scrollend', aim)
          AIM_INTERRUPTS.forEach(type => window.removeEventListener(type, stop, true))
        }
        // A timer stands in for scrollend where it is missing. Elsewhere it ends a wait that no scrollend will end:
        // nothing moves when the heading is already in place or the page cannot scroll that far.
        const wait = () => {
          const ends = 'onscrollend' in window
          if (ends) window.addEventListener('scrollend', aim, { once: true })
          clearTimeout(timer)
          timer = setTimeout(aim, ends ? 3000 : 1000)
        }
        const aim = () => {
          const top = window.scrollY
          const drift = heading.getBoundingClientRect().top - offset
          if (Math.abs(drift) <= 2 || ++tries > 3) return stop()
          window.scrollTo({ top: Math.max(0, top + drift), behavior: 'auto' })
          // At the end of the page the heading cannot rise any further.
          if (Math.abs(window.scrollY - top) < 1) stop()
          else wait()
        }
        stopAiming()
        stopAiming = stop
        AIM_INTERRUPTS.forEach(type => window.addEventListener(type, stop, { capture: true, passive: true }))
        wait()
      }

      // toc元素點擊
      $cardToc.addEventListener('click', e => {
        const $target = e.target.closest('.toc-link')
        if (!$target) return
        const heading = document.getElementById(decodeURIComponent($target.getAttribute('href').slice(1)))
        if (!heading) return
        e.preventDefault()
        const offset = parseFloat(window.getComputedStyle(heading).scrollMarginTop) || 180
        const behavior = btf.scrollBehavior()
        window.scrollTo({ top: Math.max(0, btf.getEleTop(heading) - offset), behavior })
        // Reduced motion jumps instantly, and scroll anchoring then holds the heading while images load.
        if (behavior === 'smooth') reAim(heading, offset)
        if (window.innerWidth <= 900) {
          window.mobileToc.close()
          heading.setAttribute('tabindex', '-1')
          heading.focus({ preventScroll: true })
        }
      })

      // Centre the active entry when it is outside the contents box (null: back to the top).
      // Measured against the box, not the viewport; scrollIntoView would move the page too.
      autoScrollToc = (item, behavior = btf.scrollBehavior()) => {
        if (window.innerWidth <= 900 && !$cardTocLayout.classList.contains('is-open')) return
        let top = 0
        if (item) {
          const box = $cardToc.getBoundingClientRect()
          const rect = item.getBoundingClientRect()
          if (rect.top >= box.top && rect.bottom <= box.bottom) return
          top = $cardToc.scrollTop + rect.top - box.top - ($cardToc.clientHeight - rect.height) / 2
        }
        top = Math.max(0, top)
        // Element.scrollTo is missing from pre-2017 engines (old in-app browsers).
        if ($cardToc.scrollTo) $cardToc.scrollTo({ top, behavior })
        else $cardToc.scrollTop = top
      }
    }

    // find head position & add active class
    const list = $article.querySelectorAll('h1,h2,h3,h4,h5,h6')
    let detectItem = ''
    const findHeadPosition = function (top) {
      let currentId = ''
      let currentIndex = ''

      list.forEach(function (ele, index) {
        if (top >= btf.getEleTop(ele) - (parseFloat(window.getComputedStyle(ele).scrollMarginTop) || 180) - 4) {
          const id = ele.id
          currentId = id ? '#' + encodeURI(id) : ''
          currentIndex = index
        }
      })

      if (detectItem === currentIndex) return

      if (isAnchor) btf.updateAnchor(currentId)

      detectItem = currentIndex

      if (isToc) {
        $cardToc.querySelectorAll('.active').forEach(i => {
          i.classList.remove('active')
          i.removeAttribute('aria-current')
        })

        if (currentId === '') {
          autoScrollToc(null)
          return
        }

        const currentActive = Array.from($tocLink).find(link => link.getAttribute('href') === currentId)
        if (!currentActive) return
        currentActive.classList.add('active')
        currentActive.setAttribute('aria-current', 'location')

        setTimeout(() => {
          autoScrollToc(currentActive)
        }, 0)

        if (isExpand) return
        let parent = currentActive.parentNode

        for (; !parent.matches('.toc'); parent = parent.parentNode) {
          if (parent.matches('li')) parent.classList.add('active')
        }
      }
    }

    // main of scroll
    window.tocScrollFn = btf.throttle(() => {
      const currentTop = window.scrollY || document.documentElement.scrollTop
      const percent = isToc && $tocPercentage && GLOBAL_CONFIG.percent.toc ? String(btf.getScrollPercent(currentTop, $article)) : ''
      findHeadPosition(currentTop)
      // skip identical writes: each textContent write is a DOM mutation the i18n observer rescans
      if (percent && $tocPercentage.textContent !== percent) $tocPercentage.textContent = percent
    }, 100)

    window.addEventListener('scroll', tocScrollFn)
  }

  /**
   * Rightside
   */
  const rightSideFn = {
    switchReadMode: (trigger) => { // read-mode
      const $body = document.body
      if ($body.classList.contains('read-mode')) return
      window.mobileToc && window.mobileToc.close()
      btf.preserveReadingPosition(() => $body.classList.add('read-mode'))
      const newEle = document.createElement('button')
      newEle.type = 'button'
      newEle.className = 'fas fa-times exit-readmode'
      newEle.title = window.ToyboxSettings ? window.ToyboxSettings.t('rightside.exitReadMode') : '退出阅读模式'
      newEle.setAttribute('aria-label', newEle.title)
      newEle.dataset.toyboxI18nTitle = 'rightside.exitReadMode'
      newEle.dataset.toyboxI18nAria = 'rightside.exitReadMode'
      $body.appendChild(newEle)

      const clickFn = () => {
        btf.preserveReadingPosition(() => $body.classList.remove('read-mode'))
        newEle.remove()
        newEle.removeEventListener('click', clickFn)
        if (trigger && trigger.getClientRects().length) trigger.focus({ preventScroll: true })
      }

      newEle.addEventListener('click', clickFn)
      newEle.focus({ preventScroll: true })
    },
    scrollToTop: () => { // Back to top
      btf.scrollToDest(0, 500)
      // The controls hide at the top, which would drop keyboard focus to <body>:
      // it moves up with the page, so the next Tab starts from the header.
      const $header = document.getElementById('page-header')
      const active = document.activeElement
      if (!$header || !active || !active.closest || !active.closest('#rightside')) return
      $header.setAttribute('tabindex', '-1')
      $header.addEventListener('blur', () => $header.removeAttribute('tabindex'), { once: true })
      $header.focus({ preventScroll: true })
    },
    hideAsideBtn: button => { // Hide aside
      const $htmlDom = document.documentElement.classList
      const saveStatus = $htmlDom.contains('hide-aside') ? 'show' : 'hide'
      btf.preserveReadingPosition(() => $htmlDom.toggle('hide-aside'))
      try { window.localStorage.setItem('toybox-aside', saveStatus) } catch (error) {}
      button && button.setAttribute('aria-pressed', String(saveStatus === 'hide'))
    },

    runMobileToc: (trigger) => {
      const toc = document.getElementById('card-toc')
      if (!toc || !window.mobileToc) return
      if (!toc.classList.contains('is-open')) window.mobileToc.open(trigger)
      else window.mobileToc.close(true)
    }
  }

  document.addEventListener('click', function (e) {
    const $target = e.target.closest && e.target.closest('button, a')
    const toc = document.getElementById('card-toc')
    if (toc && toc.classList.contains('is-open') && !e.target.closest('#card-toc, [data-reader-action="toc"], #mobile-toc-button')) window.mobileToc.close()
    if ($target && $target.dataset.readerAction) {
      if ($target.dataset.readerAction === 'toc') rightSideFn.runMobileToc($target)
      if ($target.dataset.readerAction === 'close-toc') window.mobileToc && window.mobileToc.close(true)
      if ($target.dataset.readerAction === 'focus') rightSideFn.switchReadMode($target)
      return
    }
    if (!$target || !$target.closest('#rightside, #toybox-preferences-panel')) return
    switch ($target.id) {
      case 'go-up':
        rightSideFn.scrollToTop()
        break
      case 'mobile-toc-button':
        rightSideFn.runMobileToc($target)
        break
      case 'readmode':
        window.ToyboxSettings && window.ToyboxSettings.closePanel()
        rightSideFn.switchReadMode($target)
        break
      case 'hide-aside-btn':
        rightSideFn.hideAsideBtn($target)
        break
      default:
        break
    }
  })

  // One Esc closes one layer. The lightbox and search come first (search marks the key
  // handled); this listener runs before the settings panel's, so it waits for an open panel.
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('.fancybox__container')) return
    const panel = document.getElementById('toybox-preferences-panel')
    if (panel && !panel.hidden) return
    // The drawer covers everything else, so it closes first.
    if (mobileSidebarOpen) {
      event.preventDefault()
      sidebarFn.close(true)
      return
    }
    const exit = document.querySelector('.exit-readmode')
    const toc = window.mobileToc && document.querySelector('#card-toc.is-open')
    if (!exit && !toc) return
    event.preventDefault()
    if (exit) exit.click()
    else window.mobileToc.close(true)
  })

  /**
   * table overflow
   */
  const addTableWrap = () => {
    document.querySelectorAll('#article-container :not(.highlight) > table, #article-container > table').forEach(item => {
      btf.wrap(item, 'div', { class: 'table-wrap' })
    })
  }

  // Printing or saving a PDF lays the whole article out at once, so lazy images
  // that were never scrolled to would print empty: they load eagerly until
  // printing ends.
  let printEager = []
  window.addEventListener('beforeprint', () => {
    printEager = Array.from(document.querySelectorAll('img[loading="lazy"]'))
    printEager.forEach(img => { img.setAttribute('loading', 'eager') })
  })
  window.addEventListener('afterprint', () => {
    printEager.forEach(img => { img.setAttribute('loading', 'lazy') })
    printEager = []
  })

  adjustMenu(true)
  $nav.classList.add('show')

  if (GLOBAL_CONFIG_SITE.isPost) {
    document.querySelectorAll('.toybox-reader-toolbar button[hidden]').forEach(button => { button.hidden = false })
  }
  // Server-rendered dates stay visible until this runs; toybox-settings.js applies
  // the saved language after this handler and the stamps follow it.
  btf.relativeDate()
  document.addEventListener('toybox:locale-change', () => { btf.relativeDate() })

  scrollFnToDo()
  addHighlightTool()
  GLOBAL_CONFIG.isPhotoFigcaption && addPhotoFigcaption()
  scrollFn()
  btf.loadLightbox(document.querySelectorAll('#article-container img:not(.no-lightbox)'))
  addTableWrap()
  $toggleMenu.addEventListener('click', () => {
    if (mobileSidebarOpen) sidebarFn.close(true)
    else sidebarFn.open()
  })

  window.addEventListener('resize', () => {
    adjustMenu(false)
    btf.isHidden(document.getElementById('toggle-menu')) && mobileSidebarOpen && sidebarFn.close()
    if (window.innerWidth > 900 && window.mobileToc && document.body.classList.contains('toybox-toc-open')) window.mobileToc.close()
  })
  document.getElementById('menu-mask').addEventListener('click', () => { sidebarFn.close() })
  // Sidebar sub-menu groups expand and collapse.
  document.querySelectorAll('#sidebar-menus .site-page.group').forEach(item => {
    item.addEventListener('click', () => { item.classList.toggle('hide') })
  })
})

// Skip link (layout.pug): focus the main content without a fragment navigation,
// which would add a history entry (Back and the B key would only undo the skip)
// and fire popstate, which reloads the paginated home page. Bound outside
// DOMContentLoaded so it never waits for (or depends on) the page init above.
document.addEventListener('click', event => {
  const link = event.target.closest && event.target.closest('.toybox-skip-link')
  if (!link || event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const target = document.getElementById(link.hash.slice(1))
  if (!target) return
  event.preventDefault()
  // Focusable only while it holds focus: a lasting tabindex would let any click on
  // the text focus the whole target and restart Tab from its top. A pointer press
  // releases it first, so the press sets the Tab position where it lands.
  if (!target.hasAttribute('tabindex')) {
    const release = () => {
      target.removeAttribute('tabindex')
      target.removeEventListener('blur', release)
      document.removeEventListener('pointerdown', release, true)
    }
    target.setAttribute('tabindex', '-1')
    target.addEventListener('blur', release)
    document.addEventListener('pointerdown', release, true)
  }
  target.focus({ preventScroll: true })
  // Honours the target's scroll-margin-top, which clears the fixed nav and toolbar.
  target.scrollIntoView()
})
