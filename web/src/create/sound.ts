export type SoundKind = 'song' | 'voice'

/**
 * One sound per card, but both drafts live in memory. The kind the person
 * last chose goes into the card; if that draft is gone the other one (if any)
 * takes over. Nothing here erases a draft.
 */
export function effectiveSound(preferred: SoundKind, hasSong: boolean, hasVoice: boolean): SoundKind | null {
  const has = (kind: SoundKind): boolean => (kind === 'song' ? hasSong : hasVoice)
  if (has(preferred)) return preferred
  const other: SoundKind = preferred === 'song' ? 'voice' : 'song'
  return has(other) ? other : null
}
