# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A skip link to the main content.
- Opening a cartridge carries its cover into the article sleeve on browsers
  with cross-document View Transitions. The system and theme motion settings
  control this effect.
- A switch for the A/B keys in the quick controls. B no longer jumps to the
  site root without a same-origin referrer, and the keys pause while the
  mobile contents are open.
- Print styles: articles print with wrapped code, in the light palette on white
  paper even from dark mode. Lazy images are left to the browser: Chrome loads
  them and waits for them before it lays out the pages.
- `image_size`: article images listed with `[width, height]` in the site's
  `source/_data/image_sizes.yml` get `width` and `height` as the article page
  renders, reserving space before download with or without `lazyload`. A
  changed or removed entry applies on the next generate without `hexo clean`.
  Images that set their own size or `data-no-size`, images in a `<picture>`, and
  unlisted URLs are unchanged; only sized images get `height: auto`, so a
  narrowed image keeps its ratio and an author's own size stays exact.

### Changed

- Desktop selection measures the rack before changing cards. Position and
  reading labels bind once per rack and still follow language changes.
- Home sprites load their atlas on the first encounter and draw on a canvas
  sized for a single hop. Pages without sprite space keep a one-pixel canvas.
- Sites can supply responsive home covers and small inline phone previews
  through the optional `toybox_home_image` helper.

- Desktop cartridges fan out around the middle of the first five articles.
  Selecting a card draws it upright above its lower, angled neighbours.
  Exposed covers respond to pointer tilt. Titles keep their line breaks as the
  overlapping edge changes hands.
  The rack scrolls just far enough to show the selected card.

- Font Awesome is no longer loaded; every icon is a pixel mask inlined in the
  stylesheet. Only the icon names drawn in `source/css/pixel-icons.css` render.
- Shared stylesheets are bundled into `index.css` (one render-blocking request);
  home-only styles load from `toybox-home.css` on the home page only.
- Only the Basic Latin Fusion Pixel subset is loaded instead of the 177 KB
  font stylesheet.
- Theme assets are versioned by content, so unchanged files keep their URL and
  cache across deploys, and identical builds produce identical HTML.
- Fancybox loads when a reader first reaches for an article image, and a click
  on an image shows it is busy instead of waiting on a stalled CDN.
- vanilla-lazyload is gone: images keep their real `src` and use native
  `loading="lazy"`. Only the first two home covers load eagerly, and the mint
  default cover is a 45 KB JPEG.
- The search index downloads when the search button is first hovered, touched
  or focused (`local_search.preload: true` still warms it after load), and it
  is revalidated, so a new post is searchable at once.
- share.js loads asynchronously and builds its buttons as soon as it runs;
  share images are absolute URLs.
- busuanzi loads only on articles, for the read count, and shows `--` when the
  counter never answers.
- The navigation bar is pinned from the first frame (`nav.fixed` now defaults
  to `true`); with `false` it stays in the page flow instead of popping in.
- Canonical and `og:url` links use the slash URL, never `index.html`.
- The interface language defaults to the site language when
  `toybox.settings.locale.default` is unset; an unknown saved language falls
  back to it too.
- Motion uses shared duration and easing tokens, transitions name their
  properties, fades pause during color mode switches, the search and contents
  overlays animate in and out, and the settings panel grows out of the gear and
  closes instantly.
- Sprites repaint only when they move to a new pixel and draw at whole-pixel
  scales; the paper meadow is WebP with a smaller JPEG fallback.
- Theme scripts are minified when the site has terser installed.
- Tall code blocks are measured in one pass, and the code toolbar holds its
  height before it is inserted.
- Related posts are ranked deterministically; social preview images match the
  cover shown on the page.
- Dead and duplicated CSS, JavaScript, template code and tests were trimmed,
  with no change in behaviour.

### Fixed

- Hovered links and search results use a darker accent in light mode so their text
  reaches 4.5:1 contrast in the cartridge and paper skins.
- Up and Down move keyboard focus between the search field and its results.
- Enabled heading permalinks have a 44-pixel pointer target and a visible keyboard focus ring.
- Short-screen cards reserve two lines for the selected title so the cover stays steady
  when switching posts. On the shortest paper racks, idle cards show a whole title line.

- The cartridge rack follows quick key presses and touch scrolling. Resizing
  keeps the selected cartridge visible. Both home appearances keep the open
  button within reach on short screens and with enlarged text, and cartridge
  titles always show whole lines there: the cover gives way first.
- The current rack stays visible while pagination loads, and leaving before the
  next page arrives cancels the flip, so Back restores the page as it was left.
  Forward and backward flips preserve direction, focus, and the language and
  relative form of newly loaded cards' dates.
- Listing routes or previewing the site preserves the published stylesheets.
  Incremental generation refreshes imported CSS and respects site overrides.
- Search: hits stay aligned when lower-casing changes length, input waits for
  committed IME text, results are escaped and titles shown as written, the
  dialog stays on screen with one scrolling area, focus returns to the opener
  and the page behind it is inert, and touch screens get 16px fields so iOS
  stops zooming. Pages render when local search is on without
  hexo-generator-searchdb.
- Esc closes only the topmost layer, and the mobile contents, search results
  and drawer no longer scroll the page behind them. The mobile drawer is an
  accessible toggle.
- Fragment jumps, the skip link and keyboard focus land just below the pinned
  bar, and on articles below the reading toolbar too; on short viewports the bar
  and the reading toolbar scroll away while the contents stay one tap away.
- The active contents entry stays inside the contents box, scroll anchoring
  works on articles, and the reading position survives the aside switch.
- Contents jumps end on the chosen heading, with its entry highlighted, even
  when images above it load during the glide.
- Back to top honours reduced motion and moves keyboard focus with the page;
  hidden rightside controls are out of reach.
- Dates older than a year keep their server-rendered form, every date tooltip
  follows the picked language, and posts without an updated date show the
  publish date.
- Preferences follow other tabs and back/forward cache restores, the saved
  language applies before first paint, and `theme-color` and `color-scheme`
  match the resolved theme, also without script when `color_mode.default` is
  `dark`.
- Reading saves stay on the saved block while late images load, resume from the
  heading anchor, survive a glance at another article, and store relative
  sleeve art as site paths.
- Content and edge controls stay clear of notches and the home indicator, and
  on landscape phones the scrolling nav spans the screen with its title and
  menus aligned to the content; the settings panel and mobile contents stay
  inside the viewport; the mobile collection rail swaps to its picker before
  first paint.
- The motion toggle shows the effective state when the system reduces motion,
  and its accessible name is its visible label; the theme's motion switch also
  stops the home rack's selection fades; Sprite Lab previews and grid stay in
  view, and the lab says why its preview is still; the footer pac-man canvas
  matches its box and screen density.
- Overflowing code blocks and their expand buttons show the whole focus ring
  when they take keyboard focus.
- Current items, search matches, the search error, the paper archive years and
  the open button reach 4.5:1 contrast in both appearances, in light and dark
  mode and in print.
- Code tools follow Hexo 7+ `syntax_highlighter`, and code copy reports its
  real result in the picked language.
- avif and post asset covers resolve on `.html` permalinks, home pages are
  recognised under a project root or a custom pagination directory, local
  friend links are escaped and rooted once, ledger excerpts show entities as
  text, and code line numbers stay out of meta descriptions.
- The 404 image shows whole and crisp.
- Remote friend lists configured with `flink_url` render again, including
  subdirectory deployments, safe text rendering, and avatar fallbacks.
- Pages no longer stop initialising when jsDelivr is unreachable.
- Saved color mode and reading layout apply before first paint.
- Pages with headings but no article TOC no longer throw.
- The page select in paged collection views is visible and readable.
- The motion toggle and Sprite Lab work when browser storage is blocked.

### Removed

- Unused stylesheets, cursors, images and Butterfly runtime code, plus the
  config keys listed in the README upgrade notes.
- vanilla-lazyload and its options, `local_search.unescape`, and the
  `busuanzi.site_uv` / `busuanzi.site_pv` counters, which no template showed.

## [1.0.0] - 2026-07-15

### Added

- Independent Toybox theme package with self-contained layouts and assets.
- Cartridge-style home page, pagination transitions, and keyboard navigation.
- Light, dark, and automatic color modes.
- English, Simplified Chinese, and Traditional Chinese interfaces.
- Local search, article table of contents, reading mode, and pixel sprites.

[Unreleased]: https://github.com/DipsySu/hexo-theme-toybox/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/DipsySu/hexo-theme-toybox/releases/tag/v1.0.0
