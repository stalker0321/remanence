import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { creatorChoices, editView, type CreatorCandidateView } from '../src/collage/creatorPreview'
import { framingCrop, framingOf, framingWindow, FRAMING_ZOOM_MAX, panFraming, settleFraming, swapSeats, zoomFraming, type Framing } from '../src/collage/framing'
import { slotAt, tapAction } from '../src/collage/SlotEditor'
import { NOTE, SENDER, TRACK, measurer, photos, sealAndOpen } from './packSeal'

/**
 * Photos moved, zoomed and swapped by hand. Android's `SlotFramingTest` reads
 * the same `protocol/fixtures/slot-framing-v1.json`: the same gesture seals the
 * same window on both (`SLOT_FRAMING=write` records it again).
 */
const FILE = resolve(__dirname, '../../protocol/fixtures/slot-framing-v1.json')
const SIZES = [[4000, 3000], [3000, 4000], [1080, 1080], [6000, 2000], [900, 1600]] as const
const CELLS = [[360, 200], [117, 174], [150, 226], [186, 186], [163, 246]] as const
const START: Framing = { fx: 0.5, fy: 0.5, z: 1 }
const size = ([width, height]: readonly [number, number]) => ({ width, height })
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9)

describe('a photo inside its frame', () => {
  it('ends in the same sealed window on both platforms', () => {
    const cases = SIZES.flatMap((source) => CELLS.map((cell, index) => {
      const steps: Array<[string, ...number[]]> = [
        ['zoom', 1 + 0.35 * (index + 1), 0.25, 0.75], ['pan', 0.2 * (index - 2), 0.13], ['zoom', 0.9, 0.5, 0.5], ['pan', -0.4, 0.31 - 0.2 * index],
      ]
      let framing = START
      const windows = steps.map(([kind, ...n]) => {
        framing = (kind === 'pan' ? panFraming(size(source), size(cell), framing, n[0]!, n[1]!) : zoomFraming(size(source), size(cell), framing, n[0]!, n[1], n[2]))!
        const w = framingWindow(size(source), size(cell), framing)!
        return [w.x, w.y, w.width, w.height]
      })
      return { source, cell, steps, windows }
    }))
    if (process.env.SLOT_FRAMING === 'write') {
      writeFileSync(FILE, `{\n  "format": "slot-framing-v1",\n  "cases": [\n${cases.map((entry) => `    ${JSON.stringify(entry)}`).join(',\n')}\n  ]\n}\n`)
    }
    expect(JSON.parse(readFileSync(FILE, 'utf8')).cases).toEqual(JSON.parse(JSON.stringify(cases)))
  })

  it('never shows an empty edge, whatever the hand does', () => {
    for (const source of SIZES) for (const cell of CELLS) for (const framing of [{ fx: -3, fy: 9, z: 0.1 }, { fx: 0, fy: 1, z: 2 }, { fx: 1, fy: 0, z: 99 }]) {
      const settled = settleFraming(size(source), size(cell), framing)!
      expect(settled.z).toBeGreaterThanOrEqual(1)
      expect(settled.z).toBeLessThanOrEqual(FRAMING_ZOOM_MAX)
      const crop = framingCrop(size(source), size(cell), framing)!
      expect(Math.min(crop.x, crop.y)).toBeGreaterThanOrEqual(0)
      expect(Math.max(crop.x + crop.width, crop.y + crop.height)).toBeLessThanOrEqual(1 + 1e-12)
      // The frame's own shape, so nothing is ever stretched.
      expect((crop.width * source[0]) / (crop.height * source[1])).toBeCloseTo(cell[0] / cell[1], 6)
    }
    expect(settleFraming({ width: 0, height: 4 }, size(CELLS[0]), START)).toBeNull()
    expect(settleFraming(size(SIZES[0]), size(CELLS[0]), { fx: Number.NaN, fy: 0, z: 1 })).toBeNull()
  })

  it('follows the finger and zooms about it', () => {
    const [source, cell] = [size(SIZES[0]), size(CELLS[3])]
    const zoomed = zoomFraming(source, cell, START, 2)!
    const before = framingCrop(source, cell, zoomed)!
    const after = framingCrop(source, cell, panFraming(source, cell, zoomed, 0.1, -0.05)!)!
    near(before.x - after.x, 0.1 * before.width)
    near(after.y - before.y, 0.05 * before.height)
    const about = framingCrop(source, cell, zoomFraming(source, cell, zoomed, 1.2, 0.3, 0.6)!)!
    near(before.x + 0.3 * before.width, about.x + 0.3 * about.width)
    near(before.y + 0.6 * before.height, about.y + 0.6 * about.height)
    // The window it seals leads back to the same framing.
    const back = framingOf(source, cell, framingWindow(source, cell, zoomed)!)!
    expect(back.z).toBeCloseTo(2, 2)
  })

  it('trades frames in place and leaves the video where it lives', () => {
    expect(swapSeats([0, 1, 2], 0, 2, null)).toEqual([2, 1, 0])
    expect(swapSeats([2, 1, 0], 0, 2, null)).toEqual([0, 1, 2])
    expect(swapSeats([0, 1, 2], 0, 1, 0)).toBeNull()
    expect(swapSeats([0, 1, 2], 1, 1, null)).toBeNull()
    expect(swapSeats([0, 1, 2], 1, 3, null)).toBeNull()
    expect([tapAction(-1, 1, null), tapAction(1, 1, null), tapAction(1, 2, null), tapAction(1, -1, null), tapAction(-1, -1, null)]).toEqual(['open', 'close', 'swap', 'close', 'none'])
    expect([tapAction(1, 0, 0), tapAction(0, 1, 0)]).toEqual(['open', 'open'])
  })
})

describe('what the hand did, sealed', () => {
  const source = photos([[1500, 1000], [1000, 1400], [1600, 1000]], false)
  const sizes = new Map(source.map((photo) => [photo.contentId, { width: photo.width, height: photo.height }]))
  const views = creatorChoices({ preview: { id: 'c', sender: SENDER, photos: source, note: NOTE, music: { artwork: false } }, measurer, track: TRACK, seed: 'h', country: 'g53' })
  const one = (grammar: string): CreatorCandidateView => views.find((view) => view.grammarId === grammar)!

  it('reaches the recipient as framed, in every new layout and the older ones', async () => {
    for (const grammar of ['g53', 'g54', 'g55', 'g56', 'g57', 'g59', 'g49', 'g50', 'g28']) {
      const view = one(grammar)
      const framings = new Map<string, Framing>([['p0', { fx: 0.3, fy: 0.4, z: 1.8 }]])
      const edited = editView(view, { seats: [2, 1, 0], framings }, sizes)
      // The slots stay in the sender's order; the frames changed hands.
      expect(edited.slots.map((slot) => slot.photoId)).toEqual(view.slots.map((slot) => slot.photoId))
      const at = (list: CreatorCandidateView, id: string) => list.slots.find((slot) => slot.photoId === id)!
      const [a, , c] = view.slots
      expect(at(edited, a!.photoId).destination).toEqual(c!.destination)
      expect(at(edited, c!.photoId).destination).toEqual(a!.destination)
      const { expression, opened } = await sealAndOpen(edited, source, true)
      expect(opened.kind, grammar).toBe('ready')
      if (opened.kind !== 'ready') continue
      for (const slot of edited.slots) {
        const placed = expression.placements.find((entry) => entry.contentId === slot.photoId)!
        expect([placed.x, placed.y, placed.width, placed.height], grammar).toEqual([slot.destination.x, slot.destination.y, slot.destination.width, slot.destination.height])
        const shown = opened.scene.photos.find((photo) => photo.contentId === slot.photoId)!
        expect(shown.destination, grammar).toEqual(slot.destination)
        expect(shown.source, grammar).toEqual(slot.sourcePx)
      }
      const window = framingWindow(sizes.get('p0')!, at(edited, 'p0').destination, framings.get('p0')!)!
      expect(at(edited, 'p0').crop, grammar).toEqual(window)
    }
  })

  it('finds the frame under the finger, gabled and turned ones too', () => {
    for (const grammar of ['g54', 'g57', 'g50']) {
      const frames = one(grammar).slots.map((slot) => ({ contentId: slot.photoId, destination: slot.destination, source: slot.sourcePx, shape: slot.shape }))
      frames.forEach((frame, index) => {
        const { x, y, width, height } = frame.destination
        expect(slotAt(frames, x + width / 2, y + height / 2), `${grammar} ${index}`).toBe(index)
      })
      expect(slotAt(frames, -5, -5)).toBe(-1)
    }
  })

  it('leaves an untouched layout exactly as it was and undoes a swap by a second one', () => {
    const view = one('g55')
    expect(editView(view, {}, sizes)).toBe(view)
    expect(editView(view, { seats: [0, 1, 2] }, sizes)).toEqual(view)
  })
})
