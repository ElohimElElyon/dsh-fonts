import { LINK_ATTR, PLUGIN_ID, getGoogleFontUrls, sanitizeFontName } from '../shared.js'

export function syncFontLinks(doc, config) {
  if (!doc || !doc.head) return
  const existing = Array.from(doc.head.querySelectorAll(`link[${LINK_ATTR}]`))
  const desired = new Map()

  if (config && config.enabled) {
    for (const raw of [config.textFont, config.codeFont]) {
      const name = sanitizeFontName(raw)
      if (!name || desired.has(name)) continue
      const urls = getGoogleFontUrls(name)
      if (urls.length > 0) desired.set(name, urls)
    }
  }

  const kept = new Set()
  for (const link of existing) {
    const family = link.getAttribute(LINK_ATTR)
    if (!family || !desired.has(family) || kept.has(family)) {
      if (link.parentNode) link.parentNode.removeChild(link)
      continue
    }
    kept.add(family)
  }

  for (const [family, urls] of desired.entries()) {
    if (kept.has(family)) continue
    const link = doc.createElement('link')
    link.setAttribute('rel', 'stylesheet')
    link.setAttribute('data-plugin', PLUGIN_ID)
    link.setAttribute(LINK_ATTR, family)
    let index = 0
    link.setAttribute('href', urls[index])
    // Step down weight axis specs when a Google Font omits 600 or is single-weight.
    link.onerror = () => {
      index += 1
      if (index < urls.length) {
        link.setAttribute('href', urls[index])
      } else {
        link.onerror = null
      }
    }
    doc.head.appendChild(link)
  }
}

export function removeFontLinks(doc) {
  if (!doc || !doc.head) return
  for (const link of Array.from(doc.head.querySelectorAll(`link[data-plugin="${PLUGIN_ID}"]`))) {
    if (link.parentNode) link.parentNode.removeChild(link)
  }
  for (const link of Array.from(doc.head.querySelectorAll(`link[${LINK_ATTR}]`))) {
    if (link.parentNode) link.parentNode.removeChild(link)
  }
}
