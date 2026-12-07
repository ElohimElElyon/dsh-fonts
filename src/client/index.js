import { PLUGIN_ID, STYLE_ID, buildFontsCss, configEquals, normalizeConfig } from '../shared.js'
import { removeFontLinks, syncFontLinks } from './fonts.js'
import { registerConfigPanel } from './config-panel.js'

export const name = PLUGIN_ID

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

export function apply(ctx, initialConfig, runtimeRequire) {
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
