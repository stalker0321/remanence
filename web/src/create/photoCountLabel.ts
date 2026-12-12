/** The Create photo counter. With a video square the first-frame tile counts toward the creator ceiling (4) but is not a photo. */
export function photoCountLabel(
  t: (key: 'photoCount' | 'photoVideoOne' | 'photoVideoMany' | 'photoOf') => string,
  tiles: number,
  hasVideo: boolean,
  max: number,
): string {
  if (!hasVideo) return `${t('photoCount')} · ${tiles} / ${max}`
  const photos = Math.max(0, tiles - 1)
  const head = t(photos === 1 ? 'photoVideoOne' : 'photoVideoMany').replace('{n}', String(photos))
  return `${head} · ${tiles} ${t('photoOf')} ${max}`
}
