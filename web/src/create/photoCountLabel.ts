import type { Language, MessageKey } from '../i18n/catalog'
import { plural } from '../i18n/plural'

/** The Create photo counter. With a video square the first-frame tile counts toward the creator ceiling (4) but is not a photo. */
export function photoCountLabel(
  t: (key: MessageKey) => string,
  language: Language,
  tiles: number,
  hasVideo: boolean,
  max: number,
): string {
  if (!hasVideo) return `${t('photoCount')} · ${tiles} / ${max}`
  const head = plural(t, language, 'photoVideo', Math.max(0, tiles - 1))
  return `${head} · ${tiles} ${t('photoOf')} ${max}`
}
