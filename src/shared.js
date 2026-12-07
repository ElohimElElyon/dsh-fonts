export const PLUGIN_ID = 'dsh-fonts'
export const STYLE_ID = 'dsh-fonts-style'
export const LINK_ATTR = 'data-dsh-fonts-family'

export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  textFont: '',
  codeFont: '',
  lineHeight: '',
  letterSpacing: '',
})

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'math',
  'emoji',
  'fangsong',
  'inherit',
  'initial',
  'unset',
])

export function sanitizeFontName(raw) {
  if (typeof raw !== 'string') return ''
  let text = raw.trim()
  if (!text) return ''

  // Allow pasting a Google Fonts page (/specimen/...) or CSS2 (?family=...) URL directly.
  const specimenMatch = /fonts\.google\.com\/specimen\/([^/?#]+)/i.exec(text)
  const gfMatch = /[?&]family=([^&]+)/i.exec(text)
  const extracted = specimenMatch ? specimenMatch[1] : (gfMatch ? gfMatch[1] : null)
  if (extracted) {
    try {
      text = decodeURIComponent(extracted.replace(/\+/g, ' '))
    } catch {
      text = extracted.replace(/\+/g, ' ')
    }
    text = text.split(':')[0]
  }

  return text
    .replace(/['";{}\\\r\n<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
}

export function sanitizeLineHeight(raw) {
  if (raw === undefined || raw === null) return ''
  const text = String(raw).trim().replace(',', '.')
  if (!text) return ''
  const num = Number(text)
  if (!Number.isFinite(num)) return ''
  const clamped = Math.min(3, Math.max(1, num))
  return String(Math.round(clamped * 100) / 100)
}

export function sanitizeLetterSpacing(raw) {
  if (raw === undefined || raw === null) return ''
  const text = String(raw).trim().replace(/em$/i, '').trim().replace(',', '.')
  if (!text) return ''
  const num = Number(text)
  if (!Number.isFinite(num)) return ''
  const clamped = Math.min(0.3, Math.max(-0.05, num))
  return String(Math.round(clamped * 1000) / 1000)
}

export function normalizeConfig(raw) {
  const input = raw && typeof raw === 'object' ? raw : {}
  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_CONFIG.enabled,
    textFont: sanitizeFontName(input.textFont || input.uiFont || input.proseFont),
    codeFont: sanitizeFontName(input.codeFont),
    lineHeight: sanitizeLineHeight(input.lineHeight),
    letterSpacing: sanitizeLetterSpacing(input.letterSpacing),
  }
}

export function configEquals(a, b) {
  return (
    a.enabled === b.enabled
    && a.textFont === b.textFont
    && a.codeFont === b.codeFont
    && a.lineHeight === b.lineHeight
    && a.letterSpacing === b.letterSpacing
  )
}

export function getGoogleFontUrls(rawName) {
  const name = sanitizeFontName(rawName)
  if (!name || GENERIC_FAMILIES.has(name.toLowerCase())) return []
  const encoded = encodeURIComponent(name).replace(/%20/g, '+')
  // display=fallback avoids layout flash on cached reloads while still rendering fast on slow links.
  return [
    `https://fonts.googleapis.com/css2?family=${encoded}:wght@300..800&display=fallback`,
    `https://fonts.googleapis.com/css2?family=${encoded}:wght@300;400;500;600;700;800&display=fallback`,
    `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;500;600;700&display=fallback`,
    `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;700&display=fallback`,
    `https://fonts.googleapis.com/css2?family=${encoded}&display=fallback`,
  ]
}

export function cssFamilyToken(rawName) {
  const name = sanitizeFontName(rawName)
  if (!name) return ''
  return GENERIC_FAMILIES.has(name.toLowerCase()) ? name.toLowerCase() : `"${name}"`
}

export function buildFontsCss(config) {
  if (!config || !config.enabled) return ''
  const rules = []
  const bodyDecls = []

  if (config.textFont) {
    const family = cssFamilyToken(config.textFont)
    bodyDecls.push(`  --dsw-font-family: ${family}, var(--dsh-font-family-text-default);`)
    bodyDecls.push('  font-family: var(--dsw-font-family);')
  }

  if (config.codeFont) {
    const family = cssFamilyToken(config.codeFont)
    bodyDecls.push(`  --ds-font-family-code: ${family}, var(--dsh-font-family-code-default);`)
  }

  if (bodyDecls.length > 0) {
    rules.unshift(['html body {', ...bodyDecls, '}'].join('\n'))
  }

  if (config.lineHeight || config.letterSpacing) {
    const decls = []
    if (config.lineHeight) decls.push(`  line-height: ${config.lineHeight};`)
    if (config.letterSpacing) decls.push(`  letter-spacing: ${config.letterSpacing}em;`)
    rules.push([
      ':is([data-chat-flow-kind="assistant-step"], [data-chat-flow-kind="assistant"]):not([data-chat-group-part="reasoning"]) :is(p, li, blockquote):not([data-variant="think"] *) {',
      ...decls,
      '}',
    ].join('\n'))

    if (config.letterSpacing) {
      rules.push([
        ':is([data-chat-flow-kind="assistant-step"], [data-chat-flow-kind="assistant"]):not([data-chat-group-part="reasoning"]) :is(p, li, blockquote) :is(code, pre, .katex) {',
        '  letter-spacing: normal;',
        '}',
      ].join('\n'))
    }
  }

  return rules.join('\n')
}

function escapeHtmlAttr(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

export function buildBootInjections(config) {
  const safe = normalizeConfig(config)
  if (!safe.enabled) return []

  const tags = []
  const seen = new Set()
  const families = []

  for (const raw of [safe.textFont, safe.codeFont]) {
    const family = sanitizeFontName(raw)
    if (!family || seen.has(family)) continue
    const urls = getGoogleFontUrls(family)
    if (urls.length === 0) continue
    seen.add(family)
    families.push([family, urls[0]])
  }

  if (families.length > 0) {
    tags.push(`<link rel="preconnect" href="https://fonts.googleapis.com" data-plugin="${PLUGIN_ID}">`)
    tags.push(`<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin data-plugin="${PLUGIN_ID}">`)
    for (const [family, href] of families) {
      tags.push(
        `<link rel="stylesheet" href="${escapeHtmlAttr(href)}" data-plugin="${PLUGIN_ID}" ${LINK_ATTR}="${escapeHtmlAttr(family)}">`,
      )
    }
  }

  const css = buildFontsCss(safe)
  if (css) {
    tags.push(`<style id="${STYLE_ID}" data-plugin="${PLUGIN_ID}">${css}</style>`)
  }

  if (tags.length === 0) return []
  return [{ kind: 'html', placement: 'head', html: tags.join('') }]
}
