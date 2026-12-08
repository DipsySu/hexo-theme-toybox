/**
 * Refer to hexo-generator-searchdb
 * https://github.com/next-theme/hexo-generator-searchdb/blob/main/dist/search.js
 * Adapted for Hexo Theme Toybox.
 */

class LocalSearch {
  constructor ({
    path = '',
    top_n_per_article = 1
  }) {
    this.path = path
    this.top_n_per_article = top_n_per_article
    this.isfetched = false
    this.datas = null
  }

  static escape (value) {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
  }

  // Article content in the index is HTML text (`&lt;`, `&#123;`, `&#x2F;`...). Decode it
  // once, without the DOM, so code symbols can be searched and entity names never match.
  static decode (value) {
    const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', middot: '·', bull: '•', times: '×', divide: '÷', deg: '°' }
    return String(value).replace(/&(#\d+|#x[\da-f]+|[a-z]+\d*);/gi, (entity, name) => {
      if (name[0] !== '#') return Object.prototype.hasOwnProperty.call(named, name) ? named[name] : entity
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : entity
    })
  }

  // Lower-case without changing the length: 'İ'.toLowerCase() is two code units,
  // which would shift every hit after it away from the original text.
  static fold (value) {
    return String(value).replace(/İ/g, 'i').toLowerCase()
  }

  getIndexByWord (words, text, caseSensitive = false) {
    const index = []
    const included = new Set()

    if (!caseSensitive) {
      text = LocalSearch.fold(text)
    }
    words.forEach(word => {
      if (!caseSensitive) {
        word = LocalSearch.fold(word)
      }
      const wordLen = word.length
      if (wordLen === 0) return
      let startPosition = 0
      let position = -1
      while ((position = text.indexOf(word, startPosition)) > -1) {
        index.push({ position, word })
        included.add(word)
        startPosition = position + wordLen
      }
    })
    // Sort index by position of keyword
    index.sort((left, right) => {
      if (left.position !== right.position) {
        return left.position - right.position
      }
      return right.word.length - left.word.length
    })
    return [index, included]
  }

  // Merge hits into slices
  mergeIntoSlice (start, end, index) {
    let item = index[0]
    let { position, word } = item
    const hits = []
    const count = new Set()
    while (position + word.length <= end && index.length !== 0) {
      count.add(word)
      hits.push({
        position,
        length: word.length
      })
      const wordEnd = position + word.length

      // Move to next position of hit
      index.shift()
      while (index.length !== 0) {
        item = index[0]
        position = item.position
        word = item.word
        if (wordEnd > position) {
          index.shift()
        } else {
          break
        }
      }
    }
    return {
      hits,
      start,
      end,
      count: count.size
    }
  }

  // Highlight title and content; the index is plain text, so every piece is escaped here.
  highlightKeyword (val, slice) {
    const escape = LocalSearch.escape
    let result = ''
    let index = slice.start
    for (const { position, length } of slice.hits) {
      result += escape(val.substring(index, position))
      index = position + length
      result += `<mark class="search-keyword">${escape(val.substring(position, index))}</mark>`
    }
    result += escape(val.substring(index, slice.end))
    return result
  }

  getResultItems (keywords) {
    const resultItems = []
    // Entries carry folded copies, so only the keywords need folding here.
    const words = keywords.map(LocalSearch.fold)
    this.datas.forEach(({ title, content, url, titleLc, contentLc }) => {
      // The number of different keywords included in the article.
      const [indexOfTitle, keysOfTitle] = this.getIndexByWord(words, titleLc, true)
      const [indexOfContent, keysOfContent] = this.getIndexByWord(words, contentLc, true)
      const includedCount = new Set([...keysOfTitle, ...keysOfContent]).size

      // Show search results
      const hitCount = indexOfTitle.length + indexOfContent.length
      if (hitCount === 0) return

      const titleHtml = indexOfTitle.length ? this.highlightKeyword(title, this.mergeIntoSlice(0, title.length, indexOfTitle)) : LocalSearch.escape(title)

      let slicesOfContent = []
      while (indexOfContent.length !== 0) {
        const remaining = indexOfContent.length
        const item = indexOfContent[0]
        const { position } = item
        // Cut out 120 characters. The maxlength of .search-input is 80.
        const start = Math.max(0, position - 20)
        const end = Math.min(content.length, position + 100)
        const slice = this.mergeIntoSlice(start, end, indexOfContent)
        // Every pass must consume a hit; one that cannot fit its own slice is dropped.
        if (indexOfContent.length === remaining) indexOfContent.shift()
        else slicesOfContent.push(slice)
      }

      // Sort slices in content by included keywords' count and hits' count
      slicesOfContent.sort((left, right) => {
        if (left.count !== right.count) {
          return right.count - left.count
        } else if (left.hits.length !== right.hits.length) {
          return right.hits.length - left.hits.length
        }
        return left.start - right.start
      })

      // Select top N slices in content
      const upperBound = parseInt(this.top_n_per_article, 10)
      if (upperBound >= 0) {
        slicesOfContent = slicesOfContent.slice(0, upperBound)
      }

      url = new URL(url, location.origin)
      url.searchParams.append('highlight', keywords.join(' '))
      const href = url.href.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

      let resultItem = `<div class="local-search-hit-item"><a href="${href}"><span class="search-result-title">${titleHtml}</span>`

      slicesOfContent.forEach(slice => {
        resultItem += `<p class="search-result">${this.highlightKeyword(content, slice)}...</p>`
      })

      resultItem += '</a></div>'
      resultItems.push({
        item: resultItem,
        id: resultItems.length,
        hitCount,
        includedCount
      })
    })
    return resultItems
  }

  fetchData () {
    if (this.isfetched) return Promise.resolve(true)
    if (this.request) return this.request
    this.state = 'loading'
    window.dispatchEvent(new Event('search:loading'))
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 12000)
    // The index URL is not versioned: revalidate it so a new post shows up at once.
    this.request = fetch(this.path, { signal: controller.signal, cache: 'no-cache' })
      .then(response => {
        if (!response.ok) throw new Error('Search index unavailable')
        return response.text()
      })
      .then(res => {
        let entries
        if (new URL(this.path, location.origin).pathname.toLowerCase().endsWith('json')) entries = JSON.parse(res)
        else {
          const xml = new DOMParser().parseFromString(res, 'text/xml')
          if (xml.querySelector('parsererror')) throw new Error('Invalid search index')
          entries = [...xml.querySelectorAll('entry')].map(element => ({
            title: element.querySelector('title')?.textContent,
            content: element.querySelector('content')?.textContent,
            url: element.querySelector('url')?.textContent
          }))
        }
        if (!Array.isArray(entries)) throw new Error('Invalid search index')
        this.datas = entries.filter(data => data && data.title && data.url).map(data => {
          const url = new URL(data.url, location.origin)
          if (!/^https?:$/.test(url.protocol)) return null
          // Plain text from here on. Titles already are (front-matter text, which the XML index
          // escapes and textContent unescapes); content is HTML, so its tags are stripped before
          // decoding and `&lt;div&gt;` stays text.
          const title = String(data.title).trim()
          const content = LocalSearch.decode(String(data.content || '').replace(/<[^>]+>/g, '')).trim()
          return {
            title,
            content,
            url: url.href,
            titleLc: LocalSearch.fold(title),
            contentLc: LocalSearch.fold(content)
          }
        }).filter(Boolean)
        this.isfetched = true
        this.state = 'loaded'
        window.dispatchEvent(new Event('search:loaded'))
        return true
      })
      .catch(() => {
        this.state = 'error'
        this.isfetched = false
        window.dispatchEvent(new Event('search:error'))
        return false
      })
      .finally(() => {
        clearTimeout(timeout)
        this.request = null
      })
    return this.request
  }

  // Highlight by wrapping node in mark elements with the given class name
  highlightText (node, slice, className) {
    const val = node.nodeValue
    let index = slice.start
    const children = []
    for (const { position, length } of slice.hits) {
      const text = document.createTextNode(val.substring(index, position))
      index = position + length
      const mark = document.createElement('mark')
      mark.className = className
      mark.appendChild(document.createTextNode(val.substr(position, length)))
      children.push(text, mark)
    }
    node.nodeValue = val.substring(index, slice.end)
    children.forEach(element => {
      node.parentNode.insertBefore(element, node)
    })
  }

  // Highlight the search words provided in the url in the text
  highlightSearchWords (body) {
    const params = new URL(location.href).searchParams.get('highlight')
    const keywords = params ? params.split(' ') : []
    if (!keywords.length || !body) return
    const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, null)
    const allNodes = []
    while (walk.nextNode()) {
      if (!walk.currentNode.parentNode.matches('button, select, textarea, .mermaid')) allNodes.push(walk.currentNode)
    }
    allNodes.forEach(node => {
      const [indexOfNode] = this.getIndexByWord(keywords, node.nodeValue)
      if (!indexOfNode.length) return
      const slice = this.mergeIntoSlice(0, node.nodeValue.length, indexOfNode)
      this.highlightText(node, slice, 'search-keyword')
    })
  }
}

;(() => {
// Search
  const { path, top_n_per_article, languages } = GLOBAL_CONFIG.localSearch
  const localSearch = new LocalSearch({
    path,
    top_n_per_article
  })

  const input = document.querySelector('#local-search-input input')
  const statsItem = document.getElementById('local-search-stats-wrap')
  let composing = false

  const inputEventFunction = () => {
    if (composing || !localSearch.isfetched) return
    const searchText = LocalSearch.fold(input.value.trim())
    const keywords = searchText.split(/[-\s]+/)
    const container = document.getElementById('local-search-results')
    // The list is replaced in place, so a focused hit would be dropped. Put the same href
    // back when a later redraw still has it (the index can arrive while a hit is focused);
    // a hit that is gone returns to the input.
    const active = document.activeElement
    const activeHref = active && container.contains(active) && active.href ? active.href : ''
    let resultItems = []
    if (searchText.length > 0) {
    // Perform local searching
      resultItems = localSearch.getResultItems(keywords)
    }
    if (keywords.length === 1 && keywords[0] === '') {
      container.classList.add('no-result')
      container.textContent = ''
      statsItem.textContent = ''
    } else if (resultItems.length === 0) {
      container.textContent = ''
      container.classList.remove('no-result')
      statsItem.textContent = languages.hits_empty.replace('${query}', searchText)
    } else {
      resultItems.sort((left, right) => {
        if (left.includedCount !== right.includedCount) {
          return right.includedCount - left.includedCount
        } else if (left.hitCount !== right.hitCount) {
          return right.hitCount - left.hitCount
        }
        return right.id - left.id
      })

      const stats = languages.hits_stats.replace(/\$\{hits}/, resultItems.length)

      container.classList.remove('no-result')
      container.innerHTML = `<div class="search-result-list">${resultItems.map(result => result.item).join('')}</div>`
      statsItem.innerHTML = `<hr><div class="search-result-stats">${stats}</div>`
    }
    if (activeHref) {
      const same = [...container.querySelectorAll('a[href]')].find(link => link.href === activeHref)
      if (same) same.focus()
      else input.focus()
    }
  }

  const $searchMask = document.getElementById('search-mask')
  const $searchDialog = document.querySelector('#local-search .search-dialog')
  const $loadDataItem = document.getElementById('loading-database')
  const $error = document.getElementById('search-error')
  const trigger = document.querySelector('#search-button > .search')
  const root = document.documentElement
  let previousFocus = null
  let inertElements = []
  let unlockScroll = null
  let hideTimer = 0

  // Stop the page scrolling without shifting it sideways when a classic scrollbar goes
  // away: keep its gutter, or, where the gutter goes too (no scrollbar-gutter support,
  // ::-webkit-scrollbar styled scrollbars), pad the body by the width it gave back.
  // The root's box is measured because Chromium only updates its clientWidth next frame.
  // No fixed box reaches into a kept gutter, the mask included; only the canvas paints
  // there, so the canvas gets the page's colour to dim with the mask (toybox-theme.css).
  const lockScroll = () => {
    const { body } = document
    const saved = [root.style.overflow, root.style.scrollbarGutter, body.style.paddingRight]
    const width = () => root.getBoundingClientRect().width
    const before = width()
    if (window.innerWidth - before > 0.5) root.style.scrollbarGutter = 'stable'
    root.style.overflow = 'hidden'
    const gap = width() - before
    if (gap > 0.5) {
      root.style.scrollbarGutter = saved[1]
      body.style.paddingRight = gap + 'px'
    } else if (root.style.scrollbarGutter === 'stable') {
      root.style.setProperty('--toybox-page-paint', getComputedStyle(body).backgroundColor)
      root.classList.add('toybox-gutter-paint')
    }
    return () => {
      root.style.overflow = saved[0]
      root.style.scrollbarGutter = saved[1]
      body.style.paddingRight = saved[2]
      root.classList.remove('toybox-gutter-paint')
      root.style.removeProperty('--toybox-page-paint')
    }
  }

  // The colour mode can change while search is open (the system theme under auto, another tab,
  // a back/forward cache restore), and the kept gutter takes the page's new colour with it.
  // toybox-settings.js switches the theme and pauses transitions before it fires the event,
  // so the body already reports its new colour.
  document.addEventListener('toybox:color-mode-change', () => {
    if (root.classList.contains('toybox-gutter-paint')) root.style.setProperty('--toybox-page-paint', getComputedStyle(document.body).backgroundColor)
  })

  // While the dialog is open the rest of the page leaves the tab order and the
  // accessibility tree; elements that were inert already are left alone.
  const setPageInert = inert => {
    if (!inert) {
      inertElements.forEach(el => el.removeAttribute('inert'))
      inertElements = []
      return
    }
    const host = $searchDialog.closest('body > *')
    inertElements = Array.from(document.body.children).filter(el => el !== host && !el.hasAttribute('inert'))
    inertElements.forEach(el => el.setAttribute('inert', ''))
  }

  // Back to the element that opened the dialog, or to the search button when that was the
  // page itself (Safari does not focus links on click) or it no longer takes focus: gone or
  // hidden. Hidden includes visibility: hidden (the closed contents overlay), which keeps its
  // boxes, so the attempt is checked instead of guessed from layout.
  const restoreFocus = () => {
    const target = previousFocus
    previousFocus = null
    if (target && target !== document.body && target.isConnected) {
      target.focus({ preventScroll: true })
      if (document.activeElement === target) return
    }
    if (trigger) trigger.focus({ preventScroll: true })
  }

  const onDialogKeydown = event => {
    // While an IME composes, Esc cancels the candidate list instead of closing the dialog.
    if (event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      closeSearch()
    } else if (event.key === 'Tab') {
      const controls = [...$searchDialog.querySelectorAll('button, input, a[href]')].filter(el => el.getClientRects().length && !el.disabled)
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // Plain arrows walk the visible hits: down from the input to the first, then between
      // them, and up from the first back to the input. A chord keeps the browser shortcut.
      if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
      const box = document.getElementById('local-search-results')
      if (!box) return
      const links = [...box.querySelectorAll('a[href]')].filter(el => el.getClientRects().length)
      if (!links.length) return
      const current = links.indexOf(document.activeElement)
      let target = null
      if (event.key === 'ArrowDown') {
        if (document.activeElement === input) target = links[0]
        else if (current >= 0 && current < links.length - 1) target = links[current + 1]
      } else if (current === 0) {
        target = input
      } else if (current > 0) {
        target = links[current - 1]
      }
      if (!target) return
      event.preventDefault()
      target.focus()
    }
  }

  // Scrolling comes back with the dialog gone, once the gutter's shade has faded out too.
  const hideDialog = () => {
    clearTimeout(hideTimer)
    $searchDialog.removeEventListener('animationend', onExitEnd)
    $searchDialog.classList.remove('is-open', 'is-closing')
    $searchDialog.removeAttribute('inert')
    if (unlockScroll) unlockScroll()
    unlockScroll = null
  }
  const onExitEnd = event => {
    if (event.target === $searchDialog) hideDialog()
  }

  const openSearch = () => {
    if ($searchDialog.classList.contains('is-open') && !$searchDialog.classList.contains('is-closing')) return
    hideDialog()
    // Taken before the settings panel closes, since closing it can move focus.
    previousFocus = document.activeElement
    if (window.ToyboxSettings) window.ToyboxSettings.closePanel()
    unlockScroll = lockScroll()
    setPageInert(true)
    // Shows the mask and hides the animated canvases under its blur (toybox-theme.css).
    root.classList.add('toybox-search-open')
    $searchDialog.classList.add('is-open')
    $searchDialog.setAttribute('aria-hidden', 'false')
    // Capture phase: the modal sees Esc before the page's handlers, which skip a handled key.
    document.addEventListener('keydown', onDialogKeydown, true)
    input.focus()
    localSearch.fetchData()
  }

  const closeSearch = () => {
    if (!$searchDialog.classList.contains('is-open') || $searchDialog.classList.contains('is-closing')) return
    document.removeEventListener('keydown', onDialogKeydown, true)
    $searchDialog.setAttribute('aria-hidden', 'true')
    root.classList.remove('toybox-search-open')
    // The page must be interactive again before focus can return to it.
    setPageInert(false)
    restoreFocus()
    // Play the exit animation, then hide. The fallback timer follows the animation's
    // computed (token) duration in case animationend never arrives.
    $searchDialog.setAttribute('inert', '')
    $searchDialog.classList.add('is-closing')
    $searchDialog.addEventListener('animationend', onExitEnd)
    const duration = parseFloat(getComputedStyle($searchDialog).animationDuration) || 0
    hideTimer = setTimeout(hideDialog, duration * 1000 + 50)
  }

  // Results are rebuilt from the whole index, so wait for a short typing pause.
  let inputTimer = 0
  const scheduleSearch = () => {
    clearTimeout(inputTimer)
    inputTimer = setTimeout(inputEventFunction, 120)
  }
  // Pinyin and other IMEs fire input for every intermediate state: search the committed text.
  // Android predictive keyboards compose Latin words the same way, so there results follow
  // each committed word (space, Enter, a suggestion) rather than each letter. That is the
  // trade-off: searching mid-composition after a pause would flash pinyin matches again.
  input.addEventListener('compositionstart', () => {
    composing = true
    clearTimeout(inputTimer)
  })
  input.addEventListener('input', event => {
    if (!event.isComposing) scheduleSearch()
  })
  input.addEventListener('compositionend', () => {
    composing = false
    scheduleSearch()
  })
  document.querySelector('#local-search .search-close-button').addEventListener('click', closeSearch)
  document.getElementById('search-retry').addEventListener('click', () => localSearch.fetchData())
  $searchMask.addEventListener('click', closeSearch)
  window.addEventListener('search:loading', () => {
    $loadDataItem.hidden = false
    $error.hidden = true
    $searchDialog.setAttribute('aria-busy', 'true')
  })
  window.addEventListener('search:error', () => {
    $loadDataItem.hidden = true
    $error.hidden = false
    $searchDialog.setAttribute('aria-busy', 'false')
  })
  window.addEventListener('search:loaded', () => {
    $loadDataItem.hidden = true
    $error.hidden = true
    $searchDialog.setAttribute('aria-busy', 'false')
    inputEventFunction()
  })
  const saveData = () => Boolean(navigator.connection && navigator.connection.saveData)
  // With `preload`, warm the index once the page has finished loading and the main
  // thread is idle; opening the dialog still fetches it on demand.
  const preloadIndex = () => {
    if (saveData()) return
    if (window.requestIdleCallback) window.requestIdleCallback(() => localSearch.fetchData(), { timeout: 5000 })
    else setTimeout(() => localSearch.fetchData(), 1500)
  }
  // Otherwise start the download when the pointer, a finger or focus reaches the search
  // button, a moment before the click that needs it.
  const warmIndex = () => {
    if (!saveData()) localSearch.fetchData()
  }

  if (trigger) {
    trigger.addEventListener('click', openSearch)
    for (const type of ['pointerenter', 'touchstart', 'focusin']) trigger.addEventListener(type, warmIndex, { once: true, passive: true })
  }
  if (GLOBAL_CONFIG.localSearch.preload) {
    if (document.readyState === 'complete') preloadIndex()
    else window.addEventListener('load', preloadIndex, { once: true })
  }
  localSearch.highlightSearchWords(document.getElementById('article-container'))
})()
