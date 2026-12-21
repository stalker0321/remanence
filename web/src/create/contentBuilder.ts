/**
 * The content step as a card builder (Astra's variant 2, Android Build 63
 * `ContentBuilder`): a tray of frame slots, then a text card and a sound card
 * whose editors open in sheets. Pure decisions only, so they are testable.
 */

export type ContentSheet = 'text' | 'sound' | 'video'

/** One slot of the tray: a held frame (photo or the video's first frame) or an empty slot that opens the picker. */
export type TraySlot = { kind: 'photo'; id: string } | { kind: 'video'; id: string } | { kind: 'empty'; index: number }

export function traySlots(ids: readonly string[], videoPosterId: string | null, max: number): TraySlot[] {
  const slots: TraySlot[] = ids.slice(0, max).map((id) => (id === videoPosterId ? { kind: 'video', id } : { kind: 'photo', id }))
  for (let index = slots.length; index < max; index++) slots.push({ kind: 'empty', index })
  return slots
}

/** What the text card is called: nothing yet, a note on the front, or a letter on the back. */
export function textKind(text: string, letter: string | null): 'empty' | 'note' | 'letter' {
  if (text.trim() === '') return 'empty'
  return letter !== null ? 'letter' : 'note'
}

/** The one line a text card shows of the text. */
export function textPreview(text: string, max = 90): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  const chars = [...flat]
  return chars.length <= max ? flat : `${chars.slice(0, max - 1).join('').trimEnd()}…`
}

/** What the sound card says: no sound, the chosen song, or the voice note with its length. */
export type SoundSummary = { kind: 'none' } | { kind: 'song'; line: string } | { kind: 'voice'; durationMs: number }

export function soundSummary(kind: 'song' | 'voice' | null, songLine: string | null, voiceMs: number | null): SoundSummary {
  if (kind === 'voice' && voiceMs !== null) return { kind: 'voice', durationMs: voiceMs }
  if (kind === 'song' && songLine !== null) return { kind: 'song', line: songLine }
  return { kind: 'none' }
}

/**
 * Switching the sound sheet's tab never deletes the other draft: the tab
 * that has a draft becomes the card's sound, an empty tab only shows its editor.
 */
export function soundAfterTab(tab: 'song' | 'voice', hasSong: boolean, hasVoice: boolean, current: 'song' | 'voice'): 'song' | 'voice' {
  if (tab === 'song' && hasSong) return 'song'
  if (tab === 'voice' && hasVoice) return 'voice'
  return current
}
