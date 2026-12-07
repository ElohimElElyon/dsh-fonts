import {
  PLUGIN_ID,
  cssFamilyToken,
  normalizeConfig,
  sanitizeFontName,
  sanitizeLetterSpacing,
  sanitizeLineHeight,
} from '../shared.js'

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

export function registerConfigPanel(ctx, runtimeRequire, setField) {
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
