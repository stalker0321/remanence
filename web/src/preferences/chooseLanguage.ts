import { isLanguageLoaded, loadLanguage, type Language } from '../i18n/catalog'
import type { SessionStore } from '../session/session'
import { writeLanguage, type PreferencePort } from './language'

let latest = 0

/**
 * The one way to change the language: remember it, bring its copy, then switch
 * the interface and `<html lang>` together. A loaded language switches at once;
 * while another one is on its way the interface keeps the current words, and
 * the last choice wins. When the copy cannot be fetched nothing changes on
 * screen and the remembered choice applies on the next visit.
 */
export function chooseLanguage(preferences: PreferencePort, store: SessionStore, language: Language): Promise<void> {
  const turn = ++latest
  const apply = () => {
    store.setLanguage(language)
    document.documentElement.lang = language
  }
  writeLanguage(preferences, language)
  if (isLanguageLoaded(language)) { apply(); return Promise.resolve() }
  return loadLanguage(language).then((ready) => { if (ready && turn === latest) apply() })
}
