/**
 * Every language the product is planned to speak, with its own name. This is
 * only the registry: a language is offered once its files exist (see
 * `languages` in catalog.ts). English first, then by endonym, Latin scripts
 * before Greek and Cyrillic; pickers keep this order.
 *
 * The same codes live in Android's `AppLocale` and in `tools/l10n_check.py`,
 * which fails when the three lists differ.
 */
export const LANGUAGE_NAMES = {
  en: 'English',
  cs: 'Čeština',
  da: 'Dansk',
  de: 'Deutsch',
  et: 'Eesti',
  es: 'Español',
  fr: 'Français',
  hr: 'Hrvatski',
  it: 'Italiano',
  lv: 'Latviešu',
  lt: 'Lietuvių',
  hu: 'Magyar',
  nl: 'Nederlands',
  nb: 'Norsk bokmål',
  pl: 'Polski',
  pt: 'Português',
  ro: 'Română',
  sk: 'Slovenčina',
  sl: 'Slovenščina',
  fi: 'Suomi',
  sv: 'Svenska',
  el: 'Ελληνικά',
  bg: 'Български',
  ru: 'Русский',
  uk: 'Українська',
} as const

export type Language = keyof typeof LANGUAGE_NAMES

export const LANGUAGE_CODES = Object.keys(LANGUAGE_NAMES) as Language[]

/** Tags browsers send for a language we carry under another code. */
const ALIASES: Readonly<Record<string, Language>> = { no: 'nb', nn: 'nb', mo: 'ro' }

/** The registry language of a BCP 47 tag: `de-AT` → `de`, `no` → `nb`, `pt-BR` → `pt`; null when we have none. */
export function languageOfTag(tag: string): Language | null {
  const base = tag.trim().toLowerCase().split(/[-_]/)[0] ?? ''
  if (Object.hasOwn(LANGUAGE_NAMES, base)) return base as Language
  return Object.hasOwn(ALIASES, base) ? ALIASES[base]! : null
}

/** The two letters on a compact switch. "UK" reads as the United Kingdom, so Ukrainian shows its country. */
export function shortLabel(language: Language): string {
  return language === 'uk' ? 'UA' : language.toUpperCase()
}
