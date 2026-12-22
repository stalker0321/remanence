import type { ArtShape } from '../src/collage/cardArt'
import type { Plan } from '../src/collage/planGrammars'

/** Pack 5's drawing as `postcard-packs-reference.json` records it; Android's `PostcardPacksTest` writes the same form. */

const round = (value: number) => Math.round(value * 1e6) / 1e6 + 0

function shape(value: ArtShape): Array<string | number | boolean> {
  switch (value.kind) {
    case 'polygon': return ['polygon', value.fill, value.alpha, ...value.points.map(round)]
    case 'slab': return ['slab', value.fill, value.alpha, value.radius, value.turn, ...value.pivot.map(round), ...value.box.map(round)]
    case 'fold': return ['fold', value.lit, ...value.points.map(round)]
    default: return ['glow', value.fill]
  }
}

export function recordedArt(plan: Plan) {
  const art = plan.art!
  return {
    clips: plan.tiles.map((tile) => tile.clip?.map(round) ?? null),
    tileTurns: plan.tiles.map((tile) => tile.rotationDeg ?? 0),
    under: art.under.map(shape),
    over: art.over.map(shape),
    turns: [art.turns.brand, art.turns.sender, art.turns.note, art.turns.music],
    note: [art.noteAlign, art.noteStand, art.noteGround],
    markInks: [art.brandInk, art.senderInk],
    syllables: art.syllables.map(({ from, to, rect, align, accent }) => [from, to, rect.x, rect.y, rect.width, rect.height, align, accent]),
    bandRadius: art.bandRadius,
  }
}
