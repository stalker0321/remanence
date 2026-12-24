import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { backPalette } from '../src/collage/CardBack'
import { creatorChoices } from '../src/collage/creatorPreview'
import type { ResolvedExpression } from '../src/collage/model'
import { prepare, type Scene } from '../src/collage/prepare'
import { PACK6_VERSION, styleById, styleIds } from '../src/collage/styles'
import { parseContentManifest } from '../src/collage/wire'
import { bytesToHex, hexToBytes } from '../src/protocol/bytes'
import { NOTE, SENDER, TRACK, measurer, photos, sealAndOpen } from './packSeal'

/**
 * Pack 6 across the platforms: `protocol/fixtures/night-cards-v1.json` holds one
 * content manifest per style as the site seals it and one as Android does. Each
 * side pins its own bytes and opens the other's (Android `NightCardsTest`).
 * `NIGHT_CARDS=write` records the site's half again.
 */
const FILE = resolve(__dirname, '../../protocol/fixtures/night-cards-v1.json')
const fixture = JSON.parse(readFileSync(FILE, 'utf8')) as { web: Record<string, string>; android: Record<string, string> }
const nightStyles = styleIds().filter((id) => styleById(id)!.version === PACK6_VERSION)
const source = photos([[1000, 1400], [1000, 1000], [1000, 1300]], false)

/** What both platforms must agree on; the crop inside each frame is the sender's choice. */
function layoutOf(expression: ResolvedExpression) {
  return {
    grammar: expression.grammarId, branch: expression.branchId, style: expression.style!.styleId,
    frames: expression.placements.map((p) => [p.x, p.y, p.width, p.height, p.shape].join()).sort(),
    note: expression.noteRegion, noteType: expression.noteType, music: expression.musicRegion,
    marks: expression.provenance, decor: expression.decor,
  }
}

async function open(hex: string): Promise<{ expression: ResolvedExpression; scene: Scene }> {
  const parsed = await parseContentManifest(hexToBytes(hex))
  const sizes = new Map(parsed.expression.input.photos.map((photo) => [photo.contentId, { width: photo.widthPx, height: photo.heightPx }]))
  const opened = await prepare(parsed.expression, parsed.note, parsed.track, sizes, measurer)
  if (opened.kind !== 'ready') throw new Error(opened.reason)
  return { expression: parsed.expression, scene: opened.scene }
}

describe('night cards across Android and the site', () => {
  it('seals every style as recorded and opens what Android sealed to the same card', async () => {
    const views = creatorChoices({
      preview: { id: 'n', sender: SENDER, photos: source, note: NOTE, music: { artwork: false } }, measurer, track: TRACK, seed: 'n', styleIds: nightStyles,
    })
    const web: Record<string, string> = {}
    for (const id of nightStyles) web[id] = bytesToHex((await sealAndOpen(views.find((view) => view.styleId === id)!, source, true)).bytes)
    if (process.env.NIGHT_CARDS === 'write') writeFileSync(FILE, `${JSON.stringify({ ...fixture, web }, null, 2)}\n`)
    else expect(web).toEqual(fixture.web)
    expect(Object.keys(fixture.android).sort()).toEqual([...nightStyles].sort())
    for (const id of nightStyles) {
      const mine = await open(web[id]!)
      const theirs = await open(fixture.android[id]!)
      expect(layoutOf(theirs.expression), id).toEqual(layoutOf(mine.expression))
      expect(theirs.scene.art, id).toEqual(mine.scene.art)
      // The photo is painted as it is: no tone, nothing over it.
      expect(theirs.scene.photos.every((photo) => photo.mono === undefined), id).toBe(true)
      expect(theirs.scene.art!.over, id).toEqual([])
      const back = styleById(id)!.back!
      expect(backPalette(theirs.scene), id).toMatchObject({ ink: back.ink, accent: back.accent })
      expect(backPalette(theirs.scene), id).toBe(backPalette(mine.scene))
    }
  })
})
