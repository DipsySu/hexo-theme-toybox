# Cartridge Library

This iteration follows the selected Cartridge Library direction: real-looking
colored plastic sleeves and tactile controls, with quiet surfaces around content.
Existing raster artwork is reused without altering the original assets.

## Page Hierarchy

- Home: one chronological rack. On desktop, the cartridges overlap like a hand
  of cards. Click an exposed cover or title to bring it forward, then click
  again to read. Slot lights and arrow keys also select a cartridge. When a visitor scrolls most of the
  selection out of view, the cartridge nearest the middle becomes current and
  stays where the visitor left it as it grows. A opens the current article.
  Browsers with cross-document view transitions can carry the cover into its sleeve.
- Archives and taxonomy detail: two-column dated article list on desktop,
  single column on phones. Small sleeves reuse each article's cover.
- Categories: colored top-edge items, counts, and flat nested category links.
- Tags: compact tactile labels, consistent sizes regardless of popularity.
- Article: cover and title above metadata; sticky desktop contents beside a
  constrained reading column. Single-column and focused reading modes remain.

## Shared Components

- Navigation: red active underline; independent search and settings controls.
- Search: centered modal, immediate input, asynchronous status, retry on failure,
  escaped results, Escape dismissal, focus return, and a keyboard focus loop.
- Settings: one top-right entry, three-way color and locale controls, motion and
  A/B key switches, reading actions only on article pages, and a home-only sprite
  preview tool. A and B are single-letter shortcuts, so they only work where
  their switch is rendered: `toybox.settings.enable: false` turns them off.
- Pagination: the lower library control shows the visible article range, a
  pixel numeric display over a native page picker, and previous/next page actions. It is visually distinct
  from the upper rack's slot lights. Home transitions preserve vertical scroll
  and return keyboard focus to the corresponding control after replacement.
- Progress: one reading meter; the TOC does not repeat a second percentage.
- Continue reading: one root-scoped local save, with the real title and progress.
  It appears only while a save exists. Only its explicit resume link restores
  position; ordinary article navigation is untouched. Completion or clearing
  removes this entry without resetting preferences or read badges.
- Decorative sprites: short home encounters after successful page changes or
  reading completion, with occasional quiet idle encounters. Motion preference
  and page visibility control their lifecycle. Non-home decorations stay behind
  content and covers, never an interactive obstacle.

## Tokens and Ownership

`source/css/cartridge-tokens.css` owns neutral surfaces, text, borders, depths,
and red/cyan/yellow/green accents for light and dark modes, plus the motion scale
and the page-to-page view transition (off under reduced motion or the motion switch).
`toybox-theme.css` owns shared chrome and secondary pages; `home-toybox.css`
owns the rack; `toybox-settings.css` owns the preferences popover.

Body text and the site name use system Chinese/Latin fonts; the Basic Latin
subset of Fusion Pixel is used for slot numbers, page digits, and numeric
console counters. Text sizes are fixed at
breakpoints, not scaled continuously with width.
Controls use visible focus rings, fixed dimensions, and reduced-motion support.
At 1024px and up, a hover-capable fine pointer gets overlapping cartridges
248–300px wide. The desktop hand opens around the middle of the first five
articles. The selected cartridge stands upright, with its neighbours angled
outward around their bottom edges by 2.1° per slot.
The rack scrolls horizontally when the hand outgrows its viewport. Touch devices
and smaller screens keep the swipeable rack.

## Rendering Contract

The initial rack and links are Pug output. Runtime code only binds selection,
page replacement, reading state, and optional decoration; it does not assemble
the initial layout. Cover assignment happens during generation (the
`toybox_cover` helper) and is shared by home, archives, article headers,
recommendations, and social previews (`og:image`, `twitter:image`, share image).
The first two home stage covers load with the page (the first at high priority);
the other covers and theme images use native lazy loading.

A site may register `toybox_home_image(url)` to return an optional `srcset`
and/or a small inline WebP `preview` for a known cover. Return nothing for
unrecognised URLs. The original image stays in `src`. Only cards from the
third onwards use previews, on screens up to 680px with scripting enabled.
Approaching the visible rack or selecting a card restores the full source.
Browsers without scripting support or an intersection observer load the
ordinary cover.
