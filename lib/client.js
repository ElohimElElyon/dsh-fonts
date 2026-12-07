window.__ModuleLoader__.load({ id: "dsh-fonts", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
const PLUGIN_ID = 'dsh-fonts'
const STYLE_ID = 'dsh-fonts-style'
const LINK_ATTR = 'data-dsh-fonts-family'

const DEFAULT_CONFIG = Object.freeze({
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

function sanitizeFontName(raw) {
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

function sanitizeLineHeight(raw) {
  if (raw === undefined || raw === null) return ''
  const text = String(raw).trim().replace(',', '.')
  if (!text) return ''
  const num = Number(text)
  if (!Number.isFinite(num)) return ''
  const clamped = Math.min(3, Math.max(1, num))
  return String(Math.round(clamped * 100) / 100)
}

function sanitizeLetterSpacing(raw) {
  if (raw === undefined || raw === null) return ''
  const text = String(raw).trim().replace(/em$/i, '').trim().replace(',', '.')
  if (!text) return ''
  const num = Number(text)
  if (!Number.isFinite(num)) return ''
  const clamped = Math.min(0.3, Math.max(-0.05, num))
  return String(Math.round(clamped * 1000) / 1000)
}

function normalizeConfig(raw) {
  const input = raw && typeof raw === 'object' ? raw : {}
  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_CONFIG.enabled,
    textFont: sanitizeFontName(input.textFont || input.uiFont || input.proseFont),
    codeFont: sanitizeFontName(input.codeFont),
    lineHeight: sanitizeLineHeight(input.lineHeight),
    letterSpacing: sanitizeLetterSpacing(input.letterSpacing),
  }
}

function configEquals(a, b) {
  return (
    a.enabled === b.enabled
    && a.textFont === b.textFont
    && a.codeFont === b.codeFont
    && a.lineHeight === b.lineHeight
    && a.letterSpacing === b.letterSpacing
  )
}

function getGoogleFontUrls(rawName) {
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

function cssFamilyToken(rawName) {
  const name = sanitizeFontName(rawName)
  if (!name) return ''
  return GENERIC_FAMILIES.has(name.toLowerCase()) ? name.toLowerCase() : `"${name}"`
}

function buildFontsCss(config) {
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

function buildBootInjections(config) {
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

function syncFontLinks(doc, config) {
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

function removeFontLinks(doc) {
  if (!doc || !doc.head) return
  for (const link of Array.from(doc.head.querySelectorAll(`link[data-plugin="${PLUGIN_ID}"]`))) {
    if (link.parentNode) link.parentNode.removeChild(link)
  }
  for (const link of Array.from(doc.head.querySelectorAll(`link[${LINK_ATTR}]`))) {
    if (link.parentNode) link.parentNode.removeChild(link)
  }
}

const HINT_ON = 'Loads Google Fonts (300-800, cached by browser + preloaded in head) or local fonts.'
const HINT_OFF = 'App and chat use default typography.'

const FIELDS = [
  {
    key: 'textFont',
    label: 'Text font',
    desc: 'Google Font name, /specimen/ URL, or local font for UI and chat.',
    placeholder: 'e.g. Lexend, Atkinson Hyperlegible Next',
    sanitize: sanitizeFontName,
  },
  {
    key: 'codeFont',
    label: 'Code font',
    desc: 'Google Font name, /specimen/ URL, or local font for code.',
    placeholder: 'e.g. JetBrains Mono, Fira Code',
    sanitize: sanitizeFontName,
  },
  {
    key: 'lineHeight',
    label: 'Line height',
    desc: 'Unitless multiplier for assistant prose (1.0 - 3.0). Empty = default.',
    placeholder: 'Default (e.g. 1.7)',
    sanitize: sanitizeLineHeight,
  },
  {
    key: 'letterSpacing',
    label: 'Letter spacing (em)',
    desc: 'Tracking for assistant prose (-0.05 - 0.3). Empty = default.',
    placeholder: 'Default (e.g. 0.02)',
    sanitize: sanitizeLetterSpacing,
  },
]

function loadModule(runtimeRequire, id) {
  if (typeof runtimeRequire !== 'function') return null
  try {
    const mod = runtimeRequire(id)
    return mod && mod.default ? mod.default : mod
  } catch {
    return null
  }
}

function registerConfigPanel(ctx, runtimeRequire, setField) {
  if (typeof ctx.inject !== 'function') return
  const React = loadModule(runtimeRequire, 'react')
  const primitives = loadModule(runtimeRequire, '@deepseek-ai/dsh-client-ui-primitives')
  if (!React || typeof React.createElement !== 'function' || !primitives || !primitives.Switch) return

  const h = React.createElement
  const { Switch, Input } = primitives

  ctx.inject(['slots', 'configForms'], (scope) => {
    const { slots, configForms } = scope
    if (!slots || typeof slots.inject !== 'function' || !configForms || typeof configForms.get !== 'function') {
      return
    }

    const form = configForms.get(PLUGIN_ID)
    if (!form) return

    function FontsConfigCard() {
      const read = () => {
        const snap = typeof form.getSnapshot === 'function' ? form.getSnapshot() : null
        return {
          config: normalizeConfig(snap && snap.value),
          writable: snap ? snap.writable !== false : true,
        }
      }

      const [state, setState] = React.useState(read)

      React.useEffect(() => {
        const sync = () => setState(read())
        sync()
        return typeof form.subscribe === 'function' ? form.subscribe(sync) : undefined
      }, [])

      const commit = (key, value) => {
        setState((prev) => ({
          ...prev,
          config: normalizeConfig({ ...prev.config, [key]: value }),
        }))
        setField(key, value)
      }

      const { config, writable } = state
      const fieldsDisabled = !writable || !config.enabled
      const activeTextFamily = config.enabled && config.textFont
        ? `${cssFamilyToken(config.textFont)}, var(--dsw-font-family)`
        : 'var(--dsw-font-family)'
      const activeCodeFamily = config.enabled && config.codeFont
        ? `${cssFamilyToken(config.codeFont)}, var(--dsh-font-family-code-default)`
        : 'var(--ds-font-family-code)'
      const activeLineHeight = config.enabled && config.lineHeight ? config.lineHeight : 1.6
      const activeTracking = config.enabled && config.letterSpacing ? `${config.letterSpacing}em` : 'normal'

      const renderField = (field) => {
        const value = config[field.key]
        const commitInput = (input) => {
          const clean = field.sanitize(input.value)
          input.value = clean
          if (clean !== value) commit(field.key, clean)
        }

        const inputProps = {
          key: `${field.key}:${value}`,
          defaultValue: value,
          placeholder: field.placeholder,
          'aria-label': field.label,
          disabled: fieldsDisabled,
          spellCheck: false,
          autoComplete: 'off',
          maxLength: 200,
          style: Input ? { width: '100%', boxSizing: 'border-box' } : {
            width: '100%',
            boxSizing: 'border-box',
            height: '32px',
            padding: '0 8px',
            borderRadius: 'var(--dsw-radius-md, 8px)',
            border: '0.5px solid var(--dsw-alias-border-l4, rgba(128,128,128,0.35))',
            background: 'var(--dsw-alias-bg-layer-1, transparent)',
            color: 'var(--dsw-alias-label-primary, inherit)',
            fontSize: '13px',
          },
          onBlur: (event) => commitInput(event.currentTarget),
          onKeyDown: (event) => {
            if (event.nativeEvent && (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)) return
            if (event.key === 'Enter') event.currentTarget.blur()
          },
        }

        return h(
          'div',
          {
            key: field.key,
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px',
              padding: '10px 0',
              borderTop: '0.5px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.16))',
              opacity: config.enabled ? 1 : 0.5,
            },
          },
          h(
            'div',
            { style: { flex: 1, minWidth: 0 } },
            h('div', {
              style: {
                fontSize: '13px',
                lineHeight: 1.5,
                color: 'var(--dsw-alias-label-primary, inherit)',
              },
            }, field.label),
            h('div', {
              style: {
                fontSize: '12px',
                lineHeight: 1.5,
                color: 'var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary, inherit))',
              },
            }, field.desc),
          ),
          h(
            'div',
            { style: { flex: '0 1 240px', minWidth: 0, display: 'flex' } },
            h(Input || 'input', inputProps),
          ),
        )
      }

      const previewMeta = [
        config.enabled && config.textFont ? config.textFont : 'Default text',
        config.enabled && config.codeFont ? config.codeFont : 'Default code',
      ]
      if (config.enabled && config.lineHeight) previewMeta.push(`LH ${config.lineHeight}`)
      if (config.enabled && config.letterSpacing) previewMeta.push(`${config.letterSpacing}em`)

      const previewCardStyle = {
        marginTop: '14px',
        borderRadius: 'var(--dsw-radius-lg, 12px)',
        border: '0.5px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.22))',
        background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.04))',
        overflow: 'hidden',
        opacity: config.enabled ? 1 : 0.55,
      }

      const previewHeaderStyle = {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '8px 14px',
        borderBottom: '0.5px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.16))',
        fontSize: '11px',
        lineHeight: 1.4,
        color: 'var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary, inherit))',
      }

      const previewBodyStyle = {
        padding: '14px 16px',
        display: 'grid',
        gap: '10px',
        fontFamily: activeTextFamily,
        color: 'var(--dsw-alias-label-primary, inherit)',
      }

      const previewHeadingStyle = {
        margin: 0,
        fontSize: '16px',
        fontWeight: 600,
        lineHeight: 1.35,
        letterSpacing: activeTracking,
        color: 'var(--dsw-alias-label-primary, inherit)',
      }

      const previewProseStyle = {
        margin: 0,
        fontSize: 'var(--dsh-content-font-size, 14px)',
        lineHeight: activeLineHeight,
        letterSpacing: activeTracking,
        color: 'var(--dsw-alias-label-primary, inherit)',
      }

      const previewCodeStyle = {
        fontFamily: activeCodeFamily,
        letterSpacing: 'normal',
        fontSize: '0.88em',
        padding: '1px 5px',
        borderRadius: 'var(--dsw-radius-sm, 5px)',
        background: 'var(--dsw-alias-markdown-inline-code, rgba(128,128,128,0.14))',
      }

      const previewWeightsStyle = {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        gap: '12px',
        padding: '6px 0 2px',
        fontSize: '12.5px',
        lineHeight: 1.4,
        letterSpacing: activeTracking,
        color: 'var(--dsw-alias-label-secondary, inherit)',
        borderTop: '0.5px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.14))',
      }

      const previewBlockCodeStyle = {
        margin: 0,
        padding: '10px 12px',
        borderRadius: 'var(--dsw-radius-md, 8px)',
        border: '0.5px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.18))',
        background: 'var(--dsw-alias-bg-base, rgba(128,128,128,0.06))',
        fontFamily: activeCodeFamily,
        fontSize: '12.5px',
        lineHeight: 1.55,
        letterSpacing: 'normal',
        color: 'var(--dsw-alias-label-primary, inherit)',
        overflowX: 'auto',
      }

      return h(
        'section',
        {
          'data-dsh-fonts-config': '1',
          style: { minWidth: 0, padding: '16px 0' },
        },
        h(
          'h3',
          {
            style: {
              margin: 0,
              fontSize: '13px',
              fontWeight: 600,
              lineHeight: 1.5,
              color: 'var(--dsw-alias-label-primary, inherit)',
            },
          },
          'Fonts',
        ),
        h(
          'div',
          { style: { display: 'grid', gap: '6px', padding: '12px 0' } },
          h(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '16px',
                fontSize: '13px',
                lineHeight: 1.5,
                color: 'var(--dsw-alias-label-primary, inherit)',
              },
            },
            h('span', { style: { flex: 1, minWidth: 0 } }, 'Enable custom fonts and spacing'),
            h(Switch, {
              checked: config.enabled,
              label: 'Enable custom fonts and spacing',
              disabled: !writable,
              onChange: (checked) => commit('enabled', Boolean(checked)),
            }),
          ),
          h(
            'p',
            {
              style: {
                margin: 0,
                fontSize: '12px',
                lineHeight: 1.5,
                color: 'var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary, inherit))',
              },
            },
            config.enabled ? HINT_ON : HINT_OFF,
          ),
        ),
        ...FIELDS.map(renderField),
        h(
          'div',
          { 'data-dsh-fonts-preview': '1', style: previewCardStyle },
          h(
            'div',
            { style: previewHeaderStyle },
            h('span', { style: { fontWeight: 600 } }, 'Live preview'),
            h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, previewMeta.join(' / ')),
          ),
          h(
            'div',
            { style: previewBodyStyle },
            h('h4', { style: previewHeadingStyle }, 'Readable typography across long sessions'),
            h(
              'p',
              { style: previewProseStyle },
              'Clear letterforms and steady line height keep your eyes anchored from line to line. Mix ',
              h('strong', { style: { fontWeight: 650 } }, 'weighted emphasis'),
              ', inline ',
              h('code', { style: previewCodeStyle }, 'renderStream()'),
              ' tokens, and calm spacing without visual crowding.',
            ),
            h(
              'pre',
              { style: previewBlockCodeStyle },
              h(
                'code',
                { style: { fontFamily: 'inherit' } },
                'const ratio = clamp(delta / width, 0.25, 0.75) // 0O 1lI => !==\nreturn tokens.filter((t) => t.weight >= 400).join(" ")',
              ),
            ),
            h(
              'div',
              { style: previewWeightsStyle },
              h('span', { style: { fontWeight: 300 } }, '300 Light'),
              h('span', { style: { fontWeight: 400 } }, '400 Regular'),
              h('span', { style: { fontWeight: 500 } }, '500 Medium'),
              h('span', { style: { fontWeight: 600 } }, '600 Semi'),
              h('span', { style: { fontWeight: 700 } }, '700 Bold'),
              h('span', { style: { marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' } }, '0123456789'),
            ),
          ),
        ),
      )
    }

    const mount = () => slots.inject('plugins.bundle.config', () => slots.register({
      name: 'plugins.bundle.config',
      key: PLUGIN_ID,
    }, FontsConfigCard))

    if (typeof configForms.whileServed === 'function') {
      scope.effect(() => configForms.whileServed([PLUGIN_ID], mount))
    } else {
      mount()
    }
  })
}

const name = PLUGIN_ID

const PAGE_STYLE_ID = 'dsh-fonts-page-style'

// Collapse the empty DetailDocument box DSH paints from our empty meta/detail.md override.
const PAGE_CHROME_CSS = [
  '[data-plugin-detail="dsh-fonts"] :not([data-plugin-config]):has(+ [data-plugin-config]) {',
  '  display: none;',
  '}',
].join('\n')

function getDocument() {
  return typeof document !== 'undefined' ? document : null
}

function mountStyle(doc, id, cssText) {
  let el = doc.getElementById(id)
  if (!el && doc.head) {
    el = doc.createElement('style')
    el.id = id
    el.setAttribute('data-plugin', PLUGIN_ID)
    doc.head.appendChild(el)
  }
  if (el) el.textContent = cssText
  return el
}

function detachStyle(el) {
  if (el && el.parentNode) el.parentNode.removeChild(el)
}

function apply(ctx, initialConfig, runtimeRequire) {
  let config = normalizeConfig(initialConfig)
  let configForm = null
  let styleEl = null
  let pageStyleEl = null
  let active = false

  const syncDom = () => {
    const doc = getDocument()
    if (!doc || !active) return

    syncFontLinks(doc, config)
    const css = buildFontsCss(config)
    if (!css) {
      detachStyle(styleEl)
      styleEl = null
      return
    }
    styleEl = mountStyle(doc, STYLE_ID, css)
  }

  const updateConfig = (nextRaw) => {
    const next = normalizeConfig(nextRaw)
    if (configEquals(next, config)) return
    config = next
    syncDom()
  }

  const setField = (key, value) => {
    const next = normalizeConfig({ ...config, [key]: value })
    updateConfig(next)
    if (configForm && typeof configForm.set === 'function') {
      void configForm.set(key, next[key])
    }
  }

  ctx.effect(() => {
    active = true
    const doc = getDocument()
    if (doc) pageStyleEl = mountStyle(doc, PAGE_STYLE_ID, PAGE_CHROME_CSS)
    syncDom()
    return () => {
      active = false
      const curDoc = getDocument()
      if (curDoc) removeFontLinks(curDoc)
      detachStyle(styleEl)
      detachStyle(pageStyleEl)
      styleEl = null
      pageStyleEl = null
    }
  })

  if (typeof ctx.inject === 'function') {
    ctx.inject(['configForms'], (scope) => {
      const form = scope.configForms && typeof scope.configForms.get === 'function'
        ? scope.configForms.get(PLUGIN_ID)
        : null
      if (!form) return
      configForm = form

      const pull = () => {
        const snap = typeof form.getSnapshot === 'function' ? form.getSnapshot() : null
        if (snap && snap.value !== undefined) updateConfig(snap.value)
      }

      pull()
      if (typeof form.subscribe === 'function') {
        scope.effect(() => {
          const off = form.subscribe(pull)
          return () => {
            off()
            if (configForm === form) configForm = null
          }
        })
      }
    })
  }

  const req = runtimeRequire || (typeof require === 'function' ? require : null)
  registerConfigPanel(ctx, req, setField)
}

module.exports = { name, apply }
return module.exports; } });
