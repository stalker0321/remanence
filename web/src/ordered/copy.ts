import type { Language, MessageKey } from '../i18n/catalog'

type PluralBase = 'orderedPostcards' | 'orderedPrintedCards' | 'orderedCounterBalance' | 'orderedOrderStatusBalance' | 'orderedSentTrialLeft'

/** `{name}` placeholders filled from `vars`. */
export function fill(text: string, vars: Readonly<Record<string, string | number>>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => name in vars ? String(vars[name]) : whole)
}

const rules = new Map<Language, Intl.PluralRules>()

/** The One / Few / Many key for `n` (English uses Many for every plural). */
export function pluralKey(language: Language, base: PluralBase, n: number): MessageKey {
  let rule = rules.get(language)
  if (!rule) { rule = new Intl.PluralRules(language); rules.set(language, rule) }
  const form = rule.select(n)
  return `${base}${form === 'one' ? 'One' : form === 'few' ? 'Few' : 'Many'}` as MessageKey
}

export function plural(t: (key: MessageKey) => string, language: Language, base: PluralBase, n: number): string {
  return fill(t(pluralKey(language, base, n)), { n })
}
