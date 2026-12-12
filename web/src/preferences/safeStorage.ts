import type { PreferencePort } from './language'

/**
 * localStorage that never throws: iOS Safari private mode, blocked cookies or
 * a full quota make every call throw, and a preference must not crash the app.
 */
export function safePreferences(storage: () => Storage | undefined = () => globalThis.localStorage): PreferencePort {
  const run = <T,>(action: (held: Storage) => T, fallback: T): T => {
    try {
      const held = storage()
      return held === undefined ? fallback : action(held)
    } catch {
      return fallback
    }
  }
  return {
    get: (key) => run((held) => held.getItem(key), null),
    set: (key, value) => run((held) => { held.setItem(key, value) }, undefined),
    remove: (key) => run((held) => { held.removeItem(key) }, undefined),
  }
}
