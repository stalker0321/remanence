/**
 * Deterministic, offline placeholder covers (Android
 * `PlaceholderPostcardCoverGenerator`): four drafts per prompt round and a
 * small ready catalog, drawn as SVG from a seed. No network, no model.
 */
export type CoverArtStyle = 'watercolor' | 'risograph' | 'film' | 'linocut' | 'pastel'
export const COVER_ART_STYLES: readonly CoverArtStyle[] = ['watercolor', 'risograph', 'film', 'linocut', 'pastel']

export interface CoverVariant {
  readonly id: string
  readonly style: CoverArtStyle
  readonly seed: number
  readonly prompt: string
  /** The sender's own collage (a data/object URL), fitted whole on the landscape front. */
  readonly imageUrl?: string
}

export const OWN_COLLAGE_ID = 'own-collage'
export const isOwnCollage = (v: CoverVariant | null | undefined): boolean => v?.id.startsWith(OWN_COLLAGE_ID) === true

function hash(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i += 1) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0
  return h
}

const mix = (a: number, b: number, c: number): number => ((Math.imul(Math.imul(a, 31) + b, 31) + c) * 0x2545f491 ^ (a << 7)) | 0

export function generatePreviews(prompt: string, style: CoverArtStyle, round: number): CoverVariant[] {
  const h = hash(prompt)
  return Array.from({ length: 4 }, (_, i) => {
    const seed = mix(h, round, i)
    return { id: `gen-${style}-${seed}`, style, seed, prompt }
  })
}

export function readyCatalog(): CoverVariant[] {
  return Array.from({ length: 6 }, (_, i) => ({ id: `ready-${i}`, style: COVER_ART_STYLES[i % COVER_ART_STYLES.length]!, seed: 9000 + i * 17, prompt: '' }))
}

/** The real chosen collage as a cover; `key` names the frozen design so a new one replaces it. */
export function ownCollageCover(imageUrl: string, key: string): CoverVariant {
  return { id: `${OWN_COLLAGE_ID}-${key}`, style: 'film', seed: 0, prompt: '', imageUrl }
}
