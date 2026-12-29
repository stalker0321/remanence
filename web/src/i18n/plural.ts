import { catalog, type Language, type MessageKey } from './catalog'

/**
 * Counted copy. Each base has one key per CLDR category of the language
 * (`orderedPostcardsOne`, `…Few`, `…Many`, `…Other`), exactly like Android's
 * `<plurals>`: English has One and Other, Slovenian One, Two, Few and Other.
 * `tools/l10n_check.py` knows which ones each language needs.
 */
export type PluralBase =
  | 'orderedPostcards' | 'orderedPrintedCards' | 'orderedCounterBalance'
  | 'orderedOrderStatusBalance' | 'photoVideo'

type Form = 'Zero' | 'One' | 'Two' | 'Few' | 'Many' | 'Other'
export type PluralKey = `${PluralBase}${Form}`

const FORMS: Record<Intl.LDMLPluralRule, Form> = { zero: 'Zero', one: 'One', two: 'Two', few: 'Few', many: 'Many', other: 'Other' }

/** `{name}` placeholders filled from `vars`. */
export function fill(text: string, vars: Readonly<Record<string, string | number>>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => name in vars ? String(vars[name]) : whole)
}

const rules = new Map<Language, Intl.PluralRules>()

/** Our Portuguese is European: "0 selos", "4,49 €". Bare `pt` counts and writes money the Brazilian way. */
export const regionOf = (language: Language): string => language === 'pt' ? 'pt-PT' : language

function rulesOf(language: Language): Intl.PluralRules {
  let rule = rules.get(language)
  if (!rule) { rule = new Intl.PluralRules(regionOf(language)); rules.set(language, rule) }
  return rule
}

/** The key endings a language file needs for every counted line, e.g. Slovenian One, Two, Few, Other. */
export function pluralForms(language: Language): Form[] {
  return rulesOf(language).resolvedOptions().pluralCategories.map((category) => FORMS[category])
}

/** The key for `n`; a form the language file leaves out reads as Other. */
export function pluralKey(language: Language, base: PluralBase, n: number): MessageKey {
  const key: PluralKey = `${base}${FORMS[rulesOf(language).select(n)]}`
  return Object.hasOwn(catalog[language], key) ? key : `${base}Other`
}

export function plural(t: (key: MessageKey) => string, language: Language, base: PluralBase, n: number): string {
  return fill(t(pluralKey(language, base, n)), { n })
}
