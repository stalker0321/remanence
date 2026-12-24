import { LANGUAGE_CODES, type Language } from '../i18n/languages'
import en from './locales/en.json'

export interface LandingStep { title: string; text: string }

type Same<T> = T extends string ? string : { [K in keyof T]: Same<T[K]> }

/**
 * Landing copy, one file per language in `locales/`; English is the source of
 * truth for the shape and stands in for a language without a file. Kept in the
 * landing's own chunks (not the app catalog), so the app bundle never carries
 * marketing text. Terms follow docs/copy-style.md. The first screen hints and
 * never lists what is inside.
 */
export type LandingCopy = Omit<Same<typeof en>, 'letter' | 'steps' | 'styleNames' | 'cities'> & {
  letter: readonly [string, string, string]
  steps: readonly [LandingStep, LandingStep, LandingStep]
  styleNames: readonly [string, string, string, string]
  cities: readonly [string, string, string, string]
}

const loaders = import.meta.glob<unknown>(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
const loaded = new Map<Language, LandingCopy>([['en', en as unknown as LandingCopy]])

/** The languages that have landing copy. */
export const landingLanguages: readonly Language[] =
  LANGUAGE_CODES.filter((code) => code === 'en' || `./locales/${code}.json` in loaders)

/** The copy when it is already here; English when the language has none; null while it is still to be fetched. */
export function landingCopyNow(language: Language): LandingCopy | null {
  return loaded.get(language) ?? (landingLanguages.includes(language) ? null : loaded.get('en')!)
}

/** Fetches a language's copy; English when that fails. */
export async function loadLandingCopy(language: Language): Promise<LandingCopy> {
  const now = landingCopyNow(language)
  if (now) return now
  try {
    const copy = await loaders[`./locales/${language}.json`]!() as LandingCopy
    loaded.set(language, copy)
    return copy
  } catch {
    return loaded.get('en')!
  }
}
