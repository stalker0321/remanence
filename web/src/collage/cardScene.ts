import { capRatio, type ArtInk, type CardArt } from './cardArt'
import type { NoteSetting } from './creatorNote'
import type { Rect } from './model'
import type { Plan } from './planGrammars'
import type { ScenePhoto, SceneProvenance } from './prepare'
import { opaqueColor, type BackTones, type CollageStyle } from './styles'

/**
 * Pack 5's art in a style's colours: what the creator's and the recipient's
 * scenes add to the sealed rectangles, from the one layout `cardLayout` finds.
 * Android `CardArt.kt` holds the same rules.
 */
export interface SceneArt extends Pick<CardArt, 'under' | 'over' | 'turns' | 'bandRadius'> {
  inks: Record<ArtInk, number>
  /** The plane the note is written on; null is the paper. */
  noteGround: number | null
  /** The back's own inks, when the style names them. */
  back: BackTones | null
}

export function artInk(style: CollageStyle, ink: ArtInk): number {
  switch (ink) {
    case 'ink': return opaqueColor(style.palette.ink)
    case 'sound': return opaqueColor(style.palette.sound)
    case 'surface': return opaqueColor(style.palette.surface)
    case 'edge': return opaqueColor(style.palette.edge)
    case 'white': return 0xffffffff
    case 'black': return 0xff000000
    default: return opaqueColor(style.accents?.[Number(ink.slice(6))] ?? style.palette.ink)
  }
}

const INKS: ArtInk[] = ['ink', 'sound', 'surface', 'edge', 'accent0', 'accent1', 'accent2', 'accent3', 'white', 'black']

export function sceneArt(art: CardArt, style: CollageStyle): SceneArt {
  return {
    under: art.under,
    over: art.over,
    turns: art.turns,
    bandRadius: art.bandRadius,
    inks: Object.fromEntries(INKS.map((ink) => [ink, artInk(style, ink)])) as Record<ArtInk, number>,
    noteGround: art.noteGround === null ? null : artInk(style, art.noteGround),
    back: style.back ?? null,
  }
}

/** The sealed rectangle's own cut, turn and tone; null when the layout has no such photo. */
export function photoDress(layout: Plan, style: CollageStyle, destination: Rect, shape: string): Pick<ScenePhoto, 'clip' | 'rotationDeg' | 'mono'> | null {
  const tile = layout.tiles.find(({ rect }) =>
    rect.x === destination.x && rect.y === destination.y && rect.width === destination.width && rect.height === destination.height)
  if (!tile || tile.shape !== shape) return null
  return {
    ...(tile.clip ? { clip: tile.clip } : {}),
    ...(tile.rotationDeg ? { rotationDeg: tile.rotationDeg } : {}),
    ...(style.surfaceMode === 'mono' ? { mono: true as const } : {}),
  }
}

/**
 * A mark as pack 5 sets it: centred on its capitals across its box and turned
 * with it, or split into syllables that stand on the bottom of their own boxes.
 */
export function dressMark(art: CardArt, style: CollageStyle, mark: SceneProvenance): SceneProvenance {
  const brand = mark.kind === 'brand'
  const ink = brand ? art.brandInk : art.senderInk
  const color = ink === null ? mark.color : artInk(style, ink)
  const across = mark.orientation === 'horizontal' ? mark.region.height : mark.region.width
  const cap = capRatio(mark.family, mark.weight, mark.italic) * mark.size
  const dressed: SceneProvenance = { ...mark, color, setting: { turn: brand ? art.turns.brand : art.turns.sender, baseline: (across + cap) / 2 } }
  if (!brand || art.syllables.length === 0) return dressed
  return {
    ...dressed,
    parts: art.syllables.map((syllable) => ({
      ...mark,
      text: mark.text.slice(syllable.from, syllable.to),
      region: syllable.rect,
      align: syllable.align,
      color: style.accents ? artInk(style, `accent${syllable.accent}` as ArtInk) : color,
      setting: { turn: 0, baseline: syllable.rect.height - 1 },
    })),
  }
}

export function noteSetting(art: CardArt, face: { family: string; weight: number; italic: boolean; size: number }): NoteSetting {
  return { align: art.noteAlign, stand: art.noteStand, cap: capRatio(face.family, face.weight, face.italic) * face.size, turn: art.turns.note }
}

