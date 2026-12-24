import { describe, expect, it } from 'vitest'
import { effectiveSound } from '../src/create/sound'
import { photoCountLabel } from '../src/create/photoCountLabel'
import { safePreferences } from '../src/preferences/safeStorage'
import { catalog, languages } from '../src/i18n/catalog'
import { readLanguage } from '../src/preferences/language'

describe('W5 voice/song drafts coexist', () => {
  it('uses the chosen kind and keeps the other draft', () => {
    expect(effectiveSound('song', true, true)).toBe('song')
    expect(effectiveSound('voice', true, true)).toBe('voice')
  })
  it('falls back to the other draft when the chosen one is gone, else nothing', () => {
    expect(effectiveSound('voice', true, false)).toBe('song')
    expect(effectiveSound('song', false, true)).toBe('voice')
    expect(effectiveSound('song', false, false)).toBeNull()
  })
})

describe('safe preferences', () => {
  const throwing = (): Storage => { throw new Error('SecurityError') }
  it('never throws when storage access itself throws', () => {
    const port = safePreferences(throwing)
    expect(port.get('k')).toBeNull()
    expect(() => port.set('k', 'v')).not.toThrow()
    expect(() => port.remove('k')).not.toThrow()
    expect(readLanguage(port, ['uk-UA'])).toBe('uk')
  })
  it('never throws when setItem hits the quota', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded') }, removeItem: () => { throw new Error('x') } } as unknown as Storage
    const port = safePreferences(() => full)
    expect(() => port.set('k', 'v')).not.toThrow()
    expect(() => port.remove('k')).not.toThrow()
  })
  it('passes values through when storage works', () => {
    const map = new Map<string, string>()
    const ok = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v) }, removeItem: (k: string) => { map.delete(k) } } as unknown as Storage
    const port = safePreferences(() => ok)
    port.set('a', '1')
    expect(port.get('a')).toBe('1')
    port.remove('a')
    expect(port.get('a')).toBeNull()
  })
  it('treats an undefined storage as empty', () => {
    expect(safePreferences(() => undefined).get('a')).toBeNull()
  })
})

describe('delivery id and scan copy', () => {
  it('names the 5-digit locator a delivery number, never a code', () => {
    expect(catalog.en.historyCode).toBe('delivery number')
    expect(catalog.ru.historyCode).toBe('номер отправки')
    expect(catalog.uk.historyCode).toBe('номер відправлення')
    for (const language of languages) {
      expect(catalog[language].historyCopy).not.toMatch(/\bcode\b|код/i)
      expect(catalog[language].historyNoCode).not.toMatch(/\bcode\b|код/i)
    }
  })
  it('keeps the no-match copy neutral about the sender cancelling', () => {
    for (const language of languages) {
      expect(catalog[language].noMatch).not.toMatch(/cancel|revok|отмен|отозв|скасов|відкликан/i)
    }
  })
})

describe('photo + video count label', () => {
  const t = (language: 'en' | 'ru') => (key: Parameters<typeof photoCountLabel>[0] extends (k: infer K) => string ? K : never) => catalog[language][key]
  it('keeps the plain counter without a video', () => {
    expect(photoCountLabel(t('en'), 'en', 3, false, 4)).toBe('3 to 4 photos · 3 / 4')
  })
  it('counts the first-frame tile toward four but not as a photo', () => {
    expect(photoCountLabel(t('en'), 'en', 3, true, 4)).toBe('2 photos + video · 3 of 4')
    expect(photoCountLabel(t('en'), 'en', 2, true, 4)).toBe('1 photo + video · 2 of 4')
    expect(photoCountLabel(t('ru'), 'ru', 3, true, 4)).toBe('2 фото + видео · 3 из 4')
  })
})
