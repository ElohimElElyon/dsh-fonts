import z from '@deepseek-ai/schemastery'
import {
  DEFAULT_CONFIG,
  PLUGIN_ID,
  buildBootInjections,
  normalizeConfig,
} from './shared.js'

export const name = PLUGIN_ID

// DSH 0.2.2+ projects volatile fields into live Settings forms; fallback keeps older Schemastery working.
const live = (schema) => (typeof schema.volatile === 'function' ? schema.volatile() : schema)

export const Config = z.object({
  enabled: live(
    z.boolean()
      .default(DEFAULT_CONFIG.enabled)
      .description('Enable custom Google Fonts and chat typography tuning.'),
  ),
  textFont: live(
    z.string()
      .default(DEFAULT_CONFIG.textFont)
      .description('Google Font name, /specimen/ URL, or local font for UI and chat.'),
  ),
  codeFont: live(
    z.string()
      .default(DEFAULT_CONFIG.codeFont)
      .description('Google Font name, /specimen/ URL, or local font for code.'),
  ),
  lineHeight: live(
    z.string()
      .default(DEFAULT_CONFIG.lineHeight)
      .description('Unitless line-height for assistant prose (1.0 to 3.0, empty for default).'),
  ),
  letterSpacing: live(
    z.string()
      .default(DEFAULT_CONFIG.letterSpacing)
      .description('Letter-spacing in em for assistant prose (-0.05 to 0.3, empty for default).'),
  ),
})

function readField(field) {
  return field && typeof field.get === 'function' ? field.get() : field
}

function readHostConfig(raw) {
  if (!raw || typeof raw !== 'object') return DEFAULT_CONFIG
  return normalizeConfig({
    enabled: readField(raw.enabled),
    textFont: readField(raw.textFont),
    codeFont: readField(raw.codeFont),
    lineHeight: readField(raw.lineHeight),
    letterSpacing: readField(raw.letterSpacing),
  })
}

export function apply(ctx, config) {
  if (!ctx || typeof ctx.on !== 'function') return
  // Inject font links and CSS into initial index.html <head> so cached fonts paint with zero FOUT.
  ctx.on('webserver/index-inject', (table) => {
    table.push(...buildBootInjections(readHostConfig(config)))
  })
}
