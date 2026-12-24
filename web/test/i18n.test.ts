import { describe, expect, it } from 'vitest'
import { catalog, languages, loadLanguage, messageKeys } from '../src/i18n/catalog'
import { LANGUAGE_CODES, languageOfTag } from '../src/i18n/languages'
import { pluralForms, pluralKey } from '../src/i18n/plural'
import en from '../src/i18n/locales/en.json'
import context from '../src/i18n/locales/context.json'
import { readLanguage, writeLanguage, type PreferencePort } from '../src/preferences/language'

function memoryPort(): PreferencePort {
  const values = new Map<string, string>()
  return {
    get: (key) => values.get(key) ?? null,
    set: (key, value) => { values.set(key, value) },
    remove: (key) => { values.delete(key) },
  }
}

/** The plural bases, from the English file: every `…One` that has a matching `…Other`. */
const bases = Object.keys(en).filter((key) => key.endsWith('Other') && key.replace(/Other$/, 'One') in en).map((key) => key.replace(/Other$/, ''))
const formOf = new RegExp(`^(${bases.join('|')})(Zero|One|Two|Few|Many|Other)$`)
const plain = Object.keys(en).filter((key) => !formOf.test(key))
const files = import.meta.glob<Record<string, string>>(['../src/i18n/locales/*.json', '!../src/i18n/locales/context.json'], { import: 'default', eager: true })
const locales = languages.map((language) => [language, files[`../src/i18n/locales/${language}.json`]!] as const)
const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort()

describe('languages', () => {
  it('ships one file per offered language and nothing under an unknown code', () => {
    expect(Object.keys(files).map((path) => /([^/]+)\.json$/.exec(path)![1]).sort()).toEqual([...languages].sort())
  })

  it('keeps the house style: lowercase start, no closing period (docs/copy-style.md)', () => {
    for (const [language, locale] of locales) for (const [key, text] of Object.entries(locale)) {
      expect(text.trim(), `${language}:${key}`).toBe(text)
      // Google's sign-in button must carry Google's own wording, capital first. German nouns are capitals.
      expect(language === 'de' || key === 'continueGoogle' || /^(Google|JPEG)/.test(text) || text[0] === text[0]!.toLowerCase(), `${language}:${key}: ${text}`).toBe(true)
      expect(/[^.]\.$/.test(text), `${language}:${key}: ${text}`).toBe(false)
    }
  })

  it('translates exactly the English keys, with the plural forms of each language', () => {
    expect(bases.length).toBeGreaterThan(4)
    expect(Object.keys(context).sort()).toEqual(Object.keys(en).sort())
    for (const [language, locale] of locales) {
      const expected = [...plain, ...bases.flatMap((base) => pluralForms(language).map((form) => base + form))]
      expect(Object.keys(locale).sort(), language).toEqual(expected.sort())
    }
  })

  it('keeps placeholders and vocabulary consistent (docs/copy-style.md glossary)', () => {
    const english = en as Record<string, string>
    for (const [language, locale] of locales) for (const [key, text] of Object.entries(locale)) {
      const source = english[key] ?? english[key.replace(formOf, '$1Other')]!
      expect(holes(text), `${language}:${key}`).toEqual(holes(source))
      if (language === 'uk') expect(text, `uk:${key}`).not.toMatch(/[ыэъё]|отримувач|лицьов/i)
      if (language === 'ru') expect(text, `ru:${key}`).not.toMatch(/[іїєґ]|лицев/i)
    }
  })

  it('has every key, filled, in every language', () => {
    for (const language of languages) {
      for (const key of messageKeys) {
        expect(catalog[language][key].length).toBeGreaterThan(0)
      }
    }
  })

  it('knows the plural rules of all 25 planned languages', () => {
    expect(LANGUAGE_CODES).toHaveLength(25)
    for (const language of LANGUAGE_CODES) {
      const forms = pluralForms(language)
      expect(forms, language).toContain('One')
      expect(forms, language).toContain('Other')
      for (let n = 0; n <= 200; n += 1) {
        // Until its file exists a language speaks English, whose forms are One and Other.
        expect(catalog[language][pluralKey(language, 'orderedPostcards', n)], `${language} ${n}`).toContain('{n}')
      }
    }
    expect([...pluralForms('sl')].sort()).toEqual(['Few', 'One', 'Other', 'Two'])
    expect([...pluralForms('lv')].sort()).toEqual(['One', 'Other', 'Zero'])
    expect([...pluralForms('fr')].sort()).toEqual(['Many', 'One', 'Other'])
    expect(pluralKey('fr', 'orderedPostcards', 0)).toBe('orderedPostcardsOne')
    // European Portuguese: zero is plural.
    expect(pluralKey('pt', 'orderedPostcards', 0)).toBe('orderedPostcardsOther')
  })

  it('finds our language behind a browser tag', () => {
    expect(['de-AT', 'pt_BR', 'no', 'nn-NO', 'NB', 'ro-MD', 'mo', 'zh-Hant', ''].map(languageOfTag))
      .toEqual(['de', 'pt', 'nb', 'nb', 'nb', 'ro', 'ro', null, null])
  })

  it('fetches a language only once and stays English for one it does not carry', async () => {
    expect(await loadLanguage('ru')).toBe(true)
    const missing = LANGUAGE_CODES.find((code) => !languages.includes(code))
    if (missing) {
      expect(await loadLanguage(missing)).toBe(false)
      expect(catalog[missing]).toBe(catalog.en)
    }
  })

  it('stores only the language preference', () => {
    const port = memoryPort()
    expect(readLanguage(port)).toBe('en')
    expect(readLanguage(port, ['uk-UA', 'en'])).toBe('uk')
    expect(readLanguage(port, ['zh-CN', 'ru'])).toBe('ru')
    expect(readLanguage(port, ['zh-CN'])).toBe('en')
    writeLanguage(port, 'ru')
    expect(readLanguage(port)).toBe('ru')
    port.set('remanence.language', 'nope')
    expect(readLanguage(port)).toBe('en')
    expect(JSON.stringify(port.get('remanence.language'))).not.toContain('token')
  })
})
