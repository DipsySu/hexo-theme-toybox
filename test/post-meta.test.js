'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const pug = require('pug')
const { file } = require('./helpers')

// The metaDates mixin as the article header and the home cards call it.
const render = pug.compile('include ./post-meta.pug\n+metaDates(item, type, \'post-meta\', \'\')\n', { filename: file('layout/includes/mixins/stamp.pug') })
const renderHand = pug.compile('include ./post-meta.pug\n+metaDates(item, type, \'post-meta\', \'\', true)\n', { filename: file('layout/includes/mixins/stamp.pug') })
const day = value => new Date(value + 'T00:00:00Z')

function stamps (item, type) {
  const html = render({
    item,
    type,
    config: { date_format: 'YYYY-MM-DD' },
    toybox_text: key => key,
    date_xml: value => value.toISOString(),
    full_date: value => value.toISOString(),
    // Hexo's date helpers print the current time for a missing date.
    date: value => (value || new Date('2099-01-01T00:00:00Z')).toISOString().slice(0, 10)
  })
  return [...html.matchAll(/data-toybox-i18n="([^"]+)">[^<]*<\/span><time[^>]*>([^<]*)<\/time>/g)].map(match => [match[1], match[2]])
}

test('created and updated stamps follow post_meta date_type', () => {
  const item = { date: day('2026-01-02'), updated: day('2026-03-04') }
  assert.deepEqual(stamps(item, 'created'), [['post.created', '2026-01-02']])
  assert.deepEqual(stamps(item, 'updated'), [['post.updated', '2026-03-04']])
  assert.deepEqual(stamps(item, 'both'), [['post.created', '2026-01-02'], ['post.updated', '2026-03-04']])
})

test('posts without an updated date never show the build time as their update', () => {
  const item = { date: day('2026-01-02'), updated: undefined }
  for (const type of ['created', 'updated', 'both']) {
    assert.deepEqual(stamps(item, type), [['post.created', '2026-01-02']], type)
  }
})

test('the hand date is visual-only and shares the semantic stamp selection', () => {
  const item = { date: day('2026-01-02'), updated: day('2026-03-04') }
  const html = renderHand({
    item, type: 'both', config: { date_format: 'YYYY-MM-DD' },
    date: value => value.toISOString().slice(0, 10), date_xml: () => '', full_date: () => '', toybox_text: key => key
  })
  assert.match(html, /class="toybox-hand-date" aria-hidden="true"/)
  assert.match(html, /2026-01-02<span class="toybox-hand-date-separator">\|<\/span>2026-03-04/)
  assert.doesNotMatch(html, /<time /)
})
