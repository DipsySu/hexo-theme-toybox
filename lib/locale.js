'use strict'

// The browser runtime ships three UI dictionaries (source/js/toybox-settings.js).
// Map a configured locale or a Hexo language code onto one of them; '' when
// none fits.
function runtimeLocale (value) {
  const code = typeof value === 'string' ? value.trim().replace(/_/g, '-').toLowerCase() : ''
  if (code === 'zh-tw' || code === 'zh-hk' || code === 'zh-mo' || code.startsWith('zh-hant')) return 'zh-TW'
  if (code === 'zh' || code.startsWith('zh-')) return 'zh-CN'
  if (code === 'en' || code.startsWith('en-')) return 'en'
  return ''
}

// The UI language a visitor sees before choosing one: toybox.settings.locale.default
// when set, otherwise the page language and then the site languages, in the order
// server strings (toybox_text) use them. Without a dictionary match: English.
function defaultLocale (theme, page, config) {
  const configured = ((((theme || {}).toybox || {}).settings || {}).locale || {}).default
  const candidates = [].concat(configured, page && page.lang, config && config.language)
  for (const candidate of candidates) {
    const locale = runtimeLocale(candidate)
    if (locale) return locale
  }
  return 'en'
}

module.exports = { runtimeLocale, defaultLocale }
