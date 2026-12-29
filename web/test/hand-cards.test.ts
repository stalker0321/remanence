import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { creatorChoices, editView } from '../src/collage/creatorPreview'
import type { Framing } from '../src/collage/framing'
import type { ResolvedExpression } from '../src/collage/model'
import { prepare } from '../src/collage/prepare'
import { PACK7_VERSION, styleById, styleIds } from '../src/collage/styles'
import { parseContentManifest } from '../src/collage/wire'
import { bytesToHex, hexToBytes } from '../src/protocol/bytes'
import { NOTE, SENDER, TRACK, measurer, photos, sealAndOpen } from './packSeal'

/**
 * Pack 7 arranged by hand, across the platforms: `protocol/fixtures/hand-cards-v1.json`
 * holds one content manifest per layout as the site seals it and one as Android
 * does, after the same swap and the same framings. Each side pins its own bytes
 * and opens the other's to the same card, crops included (Android `HandCardsTest`).
 * `HAND_CARDS=write` records the site's half again.
 */
const FILE = resolve(__dirname, '../../protocol/fixtures/hand-cards-v1.json')
const read = (): { edits: unknown; web: Record<string, string>; android: Record<string, string> } => JSON.parse(readFileSync(FILE, 'utf8'))
const source = photos([[1500, 1000], [1600, 1000], [1400, 1000]], false)
const sizes = new Map(source.map((photo) => [photo.contentId, { width: photo.width, height: photo.height }]))
/** The first palette of each layout, in registry order. */
const styles = [53, 54, 55, 56, 57, 58, 59].map((gid) => styleIds().find((id) => styleById(id)!.version === PACK7_VERSION && styleById(id)!.grammar === gid)!)
const FRAMINGS: Record<string, Framing> = { p0: { fx: 0.3, fy: 0.4, z: 1.8 }, p1: { fx: 0.62, fy: 0.5, z: 1 }, p2: { fx: 0.5, fy: 0.7, z: 2.5 } }

const cardOf = (expression: ResolvedExpression) => ({
  grammar: expression.grammarId, branch: expression.branchId, style: expression.style!.styleId,
  placements: expression.placements, note: expression.noteRegion, noteType: expression.noteType, music: expression.musicRegion,
  marks: expression.provenance, decor: expression.decor,
})

async function open(hex: string) {
  const parsed = await parseContentManifest(hexToBytes(hex))
  const opened = await prepare(parsed.expression, parsed.note, parsed.track, sizes, measurer)
  if (opened.kind !== 'ready') throw new Error(opened.reason)
  return { expression: parsed.expression, scene: opened.scene }
}

describe('cards arranged by hand across Android and the site', () => {
  it('seals the swap and the framings as recorded and opens what Android sealed to the same card', async () => {
    const views = creatorChoices({
      preview: { id: 'h', sender: SENDER, photos: source, note: NOTE, music: { artwork: false } }, measurer, track: TRACK, seed: 'h', styleIds: styles,
    })
    const web: Record<string, string> = {}
    for (const id of styles) {
      const view = views.find((entry) => entry.styleId === id)!
      // The authored seats first, so both sides start from the same card.
      const seats = view.slots.map((_slot, index) => view.slots.length - 1 - index)
      const { opened, bytes } = await sealAndOpen(editView(view, { seats, framings: new Map(Object.entries(FRAMINGS)) }, sizes), source, true)
      expect(opened.kind, id).toBe('ready')
      web[id] = bytesToHex(bytes)
    }
    if (process.env.HAND_CARDS === 'write') {
      let android = {}
      try { android = read().android } catch { /* the first recording */ }
      writeFileSync(FILE, `${JSON.stringify({ format: 'hand-cards-v1', framings: FRAMINGS, web, android }, null, 2)}\n`)
    }
    const fixture = read()
    expect(web).toEqual(fixture.web)
    expect(Object.keys(fixture.android).sort()).toEqual([...styles].sort())
    for (const id of styles) {
      const mine = await open(web[id]!)
      const theirs = await open(fixture.android[id]!)
      expect(cardOf(theirs.expression), id).toEqual(cardOf(mine.expression))
      expect(theirs.scene, id).toEqual(mine.scene)
    }
  })
})
