import en from './locales/en.json'
import { LANGUAGE_CODES, type Language } from './languages'
import type { PluralKey } from './plural'

export type { Language } from './languages'

/**
 * Interface copy lives in `locales/<code>.json`; English is the source of
 * truth for keys and the only language in the first download. Every other one
 * is its own chunk, fetched when it is chosen. To add a language, drop its
 * JSON in `locales/`: the glob below picks it up and the pickers offer it
 * (docs/copy-style.md, "Adding a language"). Missing strings stay English.
 */
const loaders = import.meta.glob<Record<string, string>>(
  ['./locales/*.json', '!./locales/en.json', '!./locales/context.json'],
  { import: 'default' },
)

const pathOf = (language: Language) => `./locales/${language}.json`

/** The languages this build carries, in registry order. */
export const languages: readonly Language[] = LANGUAGE_CODES.filter((code) => code === 'en' || pathOf(code) in loaders)

export type MessageKey = keyof typeof en | PluralKey

export const messageKeys = Object.keys(en) as (keyof typeof en)[]

type Dictionary = Record<MessageKey, string>

const english = en as Dictionary

/** Copy by language. English stands in for a language until `loadLanguage` has brought it. */
export const catalog = Object.fromEntries(LANGUAGE_CODES.map((code) => [code, english])) as Record<Language, Dictionary>

const loaded = new Set<Language>(['en'])

export const isLanguageLoaded = (language: Language): boolean => loaded.has(language)

/** Brings a language into `catalog`. False when it is not carried or could not be fetched; English then stays. */
export async function loadLanguage(language: Language): Promise<boolean> {
  if (loaded.has(language)) return true
  const load = loaders[pathOf(language)]
  if (!load) return false
  try {
    catalog[language] = { ...english, ...await load() }
    loaded.add(language)
    return true
  } catch {
    return false
  }
}

export async function loadAllLanguages(): Promise<void> {
  await Promise.all(languages.map(loadLanguage))
}
