import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import {
  DEFAULT_CONFIG,
  buildBootInjections,
  buildFontsCss,
  getGoogleFontUrls,
  normalizeConfig,
  sanitizeFontName,
  sanitizeLetterSpacing,
  sanitizeLineHeight,
} from '../src/shared.js'
import { removeFontLinks, syncFontLinks } from '../src/client/fonts.js'
import { apply as applyClient, name as clientName } from '../src/client/index.js'

const ROOT = resolve(import.meta.dirname, '..')

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase()
    this.parentNode = null
    this.childNodes = []
    this.attributes = new Map()
    this.textContent = ''
    this.onerror = null
  }

  get id() {
    return this.getAttribute('id') || ''
  }

  set id(value) {
    this.setAttribute('id', value)
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value))
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null
  }

  hasAttribute(name) {
    return this.attributes.has(name)
  }

  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    this.childNodes.push(child)
    return child
  }

  removeChild(child) {
    const idx = this.childNodes.indexOf(child)
    if (idx === -1) throw new Error('Child not found')
    this.childNodes.splice(idx, 1)
    child.parentNode = null
    return child
  }

  querySelectorAll(selector) {
    const eq = /^([a-z]+)\[([^=\]]+)="([^"]*)"\]$/i.exec(selector.trim())
    const bare = /^([a-z]+)\[([^=\]]+)\]$/i.exec(selector.trim())
    const out = []
    for (const child of this.childNodes) {
      if (eq && child.tagName === eq[1].toUpperCase() && child.getAttribute(eq[2]) === eq[3]) {
        out.push(child)
      } else if (bare && child.tagName === bare[1].toUpperCase() && child.hasAttribute(bare[2])) {
        out.push(child)
      }
      out.push(...child.querySelectorAll(selector))
    }
    return out
  }
}

class FakeDocument {
  constructor() {
    this.head = new FakeElement('head')
    this.body = new FakeElement('body')
  }

  createElement(tag) {
    return new FakeElement(tag)
  }

  getElementById(id) {
    const find = (node) => {
      for (const child of node.childNodes) {
        if (child.id === id) return child
        const hit = find(child)
        if (hit) return hit
      }
      return null
    }
    return find(this.head) || find(this.body)
  }
}

test('sanitizers clean font names, Google Fonts URLs, line-height, and letter-spacing', () => {
  assert.deepEqual(normalizeConfig(undefined), DEFAULT_CONFIG)
  assert.equal(sanitizeFontName('  "Lexend"; }  '), 'Lexend')
  assert.equal(
    sanitizeFontName('https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;600&display=swap'),
    'Atkinson Hyperlegible Next',
  )
  assert.equal(
    sanitizeFontName('https://fonts.google.com/specimen/JetBrains+Mono?query=mono'),
    'JetBrains Mono',
  )
  assert.equal(sanitizeLineHeight('1,75'), '1.75')
  assert.equal(sanitizeLineHeight('99'), '3')
  assert.equal(sanitizeLineHeight('0.2'), '1')
  assert.equal(sanitizeLineHeight('abc'), '')
  assert.equal(sanitizeLetterSpacing('0,02em'), '0.02')
  assert.equal(sanitizeLetterSpacing('-0.5'), '-0.05')
  assert.equal(sanitizeLetterSpacing('0.9'), '0.3')
})

test('Google Fonts loader generates fallback chain and skips generic families', () => {
  assert.deepEqual(getGoogleFontUrls('sans-serif'), [])
  const urls = getGoogleFontUrls('Atkinson Hyperlegible Next')
  assert.equal(urls.length, 5)
  assert.equal(urls[0], 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@300..800&display=fallback')
  assert.equal(urls[1], 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@300;400;500;600;700;800&display=fallback')
  assert.equal(urls[2], 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;500;600;700&display=fallback')
  assert.equal(urls[3], 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;700&display=fallback')
  assert.equal(urls[4], 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next&display=fallback')

  const doc = new FakeDocument()
  syncFontLinks(doc, normalizeConfig({ enabled: true, textFont: 'Atkinson Hyperlegible', codeFont: 'JetBrains Mono' }))
  const links = doc.head.querySelectorAll('link[data-dsh-fonts-family]')
  assert.equal(links.length, 2)
  assert.equal(links[0].getAttribute('href'), getGoogleFontUrls('Atkinson Hyperlegible')[0])

  const expectedUrls = getGoogleFontUrls('Atkinson Hyperlegible')
  for (let i = 1; i < expectedUrls.length; i += 1) {
    links[0].onerror()
    assert.equal(links[0].getAttribute('href'), expectedUrls[i])
  }
  links[0].onerror()
  assert.equal(links[0].onerror, null)

  removeFontLinks(doc)
  assert.equal(doc.head.querySelectorAll('link[data-dsh-fonts-family]').length, 0)
})

test('buildFontsCss supports global text font, code font, and prose spacing', () => {
  assert.equal(buildFontsCss(DEFAULT_CONFIG), '')
  assert.equal(buildFontsCss(normalizeConfig({ enabled: false, textFont: 'Lexend' })), '')

  const css = buildFontsCss(normalizeConfig({
    enabled: true,
    textFont: 'Lexend',
    codeFont: 'JetBrains Mono',
    lineHeight: '1.7',
    letterSpacing: '0.02',
  }))
  assert.match(css, /--dsw-font-family: "Lexend", var\(--dsh-font-family-text-default\);/)
  assert.match(css, /--ds-font-family-code: "JetBrains Mono", var\(--dsh-font-family-code-default\);/)
  assert.match(css, /line-height: 1\.7;/)
  assert.match(css, /letter-spacing: 0\.02em;/)
  assert.match(css, /letter-spacing: normal;/)
})

test('host buildBootInjections emits preconnect, font links, and style in head for zero-FOUT reload', () => {
  assert.deepEqual(buildBootInjections(DEFAULT_CONFIG), [])
  const rows = buildBootInjections({
    enabled: true,
    textFont: 'Lexend',
    codeFont: 'JetBrains Mono',
  })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].kind, 'html')
  assert.equal(rows[0].placement, 'head')
  assert.match(rows[0].html, /rel="preconnect" href="https:\/\/fonts\.gstatic\.com"/)
  assert.match(rows[0].html, /data-dsh-fonts-family="Lexend"/)
  assert.match(rows[0].html, /data-dsh-fonts-family="JetBrains Mono"/)
  assert.match(rows[0].html, /<style id="dsh-fonts-style" data-plugin="dsh-fonts">/)
})

test('client apply wires Text font, Code font, Google Fonts links, and full teardown', () => {
  const doc = new FakeDocument()
  const prevDoc = globalThis.document
  globalThis.document = doc

  try {
    const disposers = []
    let currentValue = { ...DEFAULT_CONFIG, textFont: 'Lexend', lineHeight: '1.65' }
    const persisted = []
    const listeners = new Set()
    const fakeForm = {
      getSnapshot: () => ({ value: currentValue, writable: true }),
      subscribe: (fn) => {
        listeners.add(fn)
        return () => listeners.delete(fn)
      },
      set: async (field, val) => {
        persisted.push([field, val])
        currentValue = { ...currentValue, [field]: val }
        for (const fn of listeners) fn()
        return true
      },
    }

    const registeredSlots = []
    const fakeSlots = {
      inject: (_name, cb) => cb(),
      register: (meta, component) => {
        registeredSlots.push({ meta, component })
        return () => {}
      },
    }

    const Switch = function Switch() {}
    const Input = function Input() {}
    const fakeReact = {
      createElement: (type, props, ...children) => ({ type, props, children }),
      useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
      useEffect: () => {},
    }

    const ctx = {
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
      },
      inject(deps, fn) {
        const scope = {
          configForms: {
            get: () => fakeForm,
            whileServed: (_ids, mount) => mount(),
          },
          slots: fakeSlots,
          effect: (eff) => {
            const dispose = eff()
            if (typeof dispose === 'function') disposers.push(dispose)
          },
        }
        if (deps.every((dep) => dep === 'configForms' || dep === 'slots')) fn(scope)
      },
    }

    assert.equal(clientName, 'dsh-fonts')
    applyClient(ctx, undefined, (id) => {
      if (id === 'react') return fakeReact
      if (id === '@deepseek-ai/dsh-client-ui-primitives') return { Switch, Input }
      return null
    })

    assert.ok(doc.getElementById('dsh-fonts-style'))
    assert.ok(doc.getElementById('dsh-fonts-page-style'))
    assert.equal(doc.head.querySelectorAll('link[data-dsh-fonts-family]').length, 1)
    assert.equal(registeredSlots.length, 1)

    const rendered = registeredSlots[0].component()
    assert.equal(rendered.type, 'section')
    assert.equal(rendered.props['data-dsh-fonts-config'], '1')
    const masterSwitch = rendered.children[1].children[0].children[1]
    const textInput = rendered.children[2].children[1].children[0]
    const codeInput = rendered.children[3].children[1].children[0]
    assert.equal(masterSwitch.type, Switch)
    assert.equal(textInput.type, Input)
    assert.equal(codeInput.type, Input)

    textInput.props.onBlur({ currentTarget: { value: 'Inter' } })
    assert.deepEqual(persisted[0], ['textFont', 'Inter'])
    assert.match(doc.getElementById('dsh-fonts-style').textContent, /--dsw-font-family: "Inter"/)
    assert.equal(doc.head.querySelectorAll('link[data-dsh-fonts-family]').length, 1)

    codeInput.props.onBlur({ currentTarget: { value: 'JetBrains Mono' } })
    assert.deepEqual(persisted[1], ['codeFont', 'JetBrains Mono'])
    assert.equal(doc.head.querySelectorAll('link[data-dsh-fonts-family]').length, 2)

    masterSwitch.props.onChange(false)
    assert.equal(doc.getElementById('dsh-fonts-style'), null)
    assert.equal(doc.head.querySelectorAll('link[data-dsh-fonts-family]').length, 0)
    assert.ok(doc.getElementById('dsh-fonts-page-style'))

    for (const dispose of disposers) dispose()
    assert.equal(doc.getElementById('dsh-fonts-style'), null)
    assert.equal(doc.getElementById('dsh-fonts-page-style'), null)
    assert.equal(doc.head.querySelectorAll('link[data-dsh-fonts-family]').length, 0)
  } finally {
    globalThis.document = prevDoc
  }
})

test('locale metadata defines Fonts title and empty detail override', () => {
  const locale = JSON.parse(readFileSync(resolve(ROOT, 'locale/en.json'), 'utf8'))
  assert.equal(locale.meta.title, 'Fonts')
  assert.equal(locale.meta.detail, 'meta/detail.md')
  assert.equal(readFileSync(resolve(ROOT, 'meta/detail.md'), 'utf8'), '')
})

test('built lib/client.js registers cleanly with window.__ModuleLoader__', () => {
  const source = readFileSync(resolve(ROOT, 'lib/client.js'), 'utf8')
  let registered = null
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(entry) {
          registered = entry
        },
      },
    },
  }
  vm.runInNewContext(source, sandbox, { filename: 'lib/client.js' })
  assert.ok(registered)
  assert.equal(registered.id, 'dsh-fonts')
  const exportsObj = registered.factory((id) => {
    assert.ok(id === 'react' || id === '@deepseek-ai/dsh-client-ui-primitives')
    return null
  })
  assert.equal(exportsObj.name, 'dsh-fonts')
  assert.equal(typeof exportsObj.apply, 'function')
})

test('all repository source and documentation files use strict 7-bit ASCII', () => {
  const targets = [
    'package.json',
    'cordis.patch.yml',
    'README.md',
    'locale',
    'meta',
    'scripts',
    'src',
    'lib',
    'test',
  ]
  const files = []
  const collect = (rel) => {
    const abs = resolve(ROOT, rel)
    const info = statSync(abs)
    if (info.isDirectory()) {
      for (const entry of readdirSync(abs)) collect(`${rel}/${entry}`)
    } else {
      files.push(rel)
    }
  }
  for (const target of targets) collect(target)

  for (const rel of files) {
    const content = readFileSync(resolve(ROOT, rel), 'utf8')
    for (let i = 0; i < content.length; i += 1) {
      assert.ok(
        content.charCodeAt(i) <= 0x7f,
        `Non-ASCII character in ${rel} at offset ${i}`,
      )
    }
  }
})
