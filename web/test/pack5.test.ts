import { describe, expect, it } from 'vitest'
import { insideClip, outline, polygonsOverlap, regionsCollide } from '../src/collage/cardArt'
import { GRID_SIZE, rejectionReason, solveCropDetailed, type CollageAnalysis } from '../src/collage/analysis/cropSolver'
import { layoutCreatorNote } from '../src/collage/creatorNote'
import { packGeometry } from '../src/collage/postcardPacks'

const TRIANGLE = [0, 0, 1, 0, 0, 1]

function analysis(face: { x: number; y: number; width: number; height: number } | null): CollageAnalysis {
  const flat = () => new Float64Array(GRID_SIZE * GRID_SIZE).fill(1)
  return {
    width: 2000, height: 2000, faces: face === null ? [] : [{ box: face, confidence: 0.9 }], objects: [], protectedRegions: [],
    importance: flat(), baselineField: flat(), objectField: flat(), saliency: flat(), edgeEnergy: flat(), structureField: flat(), gridSize: GRID_SIZE,
  }
}

describe('pack 5 outlines', () => {
  it('knows the inside of a convex cut, its edge included', () => {
    expect(insideClip(0.2, 0.2, TRIANGLE)).toBe(true)
    expect(insideClip(0.5, 0.5, TRIANGLE)).toBe(true)
    expect(insideClip(0.6, 0.6, TRIANGLE)).toBe(false)
  })

  it('compares cut and turned regions as drawn, plain ones as before', () => {
    const rect = { x: 0, y: 0, width: 100, height: 100 }
    const other = [1, 0, 1, 1, 0, 1]
    expect(regionsCollide({ rect, turn: 0 }, { rect, turn: 0 })).toBe(true)
    expect(regionsCollide({ rect, clip: TRIANGLE, turn: 0 }, { rect, clip: other, turn: 0 })).toBe(false)
    expect(regionsCollide({ rect, turn: 0 }, { rect: { ...rect, x: 100 }, turn: 0 })).toBe(false)
    expect(regionsCollide({ rect, turn: 0 }, { rect: { ...rect, x: 100 }, turn: 30 })).toBe(true)
    expect(polygonsOverlap(outline(rect, undefined, 0), outline(rect, undefined, 45), 0.8)).toBe(true)
  })
})

describe('faces in pack 5 frames', () => {
  const cut = { width: 200, height: 200, clip: TRIANGLE }

  it('rejects a window whose polygon cuts a face, and accepts one that keeps it whole', () => {
    const whole = { x: 0, y: 0, width: 1, height: 1 }
    const corner = analysis({ x: 0.7, y: 0.7, width: 0.2, height: 0.2 })
    expect(rejectionReason(corner, { width: 200, height: 200 }, whole, 'rect', 'BALANCED')).toBeNull()
    expect(rejectionReason(corner, cut, whole, TRIANGLE as never, 'BALANCED')).toBe('FACE_CROSSES_CROP_OR_MASK')
    expect(solveCropDetailed(corner, cut, 'BALANCED')).toEqual({ kind: 'rejected', reason: 'FACE_CROSSES_CROP_OR_MASK' })
    expect(solveCropDetailed(analysis({ x: 0.1, y: 0.1, width: 0.2, height: 0.2 }), cut, 'BALANCED').kind).toBe('solved')
  })

  it('never slices a wide face into the narrow slide or the narrow blade', () => {
    const wide = analysis({ x: 0.1, y: 0.3, width: 0.8, height: 0.4 })
    for (const gid of [49, 50]) {
      const plan = packGeometry(gid, 4, true, true, false)!
      const narrow = plan.tiles.reduce((a, b) => a.rect.width / a.rect.height < b.rect.width / b.rect.height ? a : b)
      expect(narrow.rect.width / narrow.rect.height).toBeLessThan(0.5)
      expect(solveCropDetailed(wide, { ...narrow.rect, shape: narrow.shape }, 'BALANCED').kind).toBe('rejected')
    }
  })
})

describe('pack 5 notes', () => {
  const face = { font: 'StudySans', weight: 400, italic: false, size: 20, line: 24 }
  const region = { x: 10, y: 100, width: 100, height: 60 }
  const width = (text: string) => text.length * 10

  it('centres the capitals of the rows and aligns each row', () => {
    const layout = layoutCreatorNote('aaaaaa bb', face, region, width, { align: 'center', stand: 'middle', cap: 14, turn: 0 })
    const single = layoutCreatorNote('aa', face, region, width, { align: 'right', stand: 'top', cap: 14, turn: 0 })
    expect(layout.lines).toEqual([{ text: 'aaaaaa bb', width: 90, x: 15, baseline: 137 }])
    expect(single.lines).toEqual([{ text: 'aa', width: 20, x: 90, baseline: 114 }])
  })

  it('overflows past its height and leaves the other grammars as they were', () => {
    expect(layoutCreatorNote('aaaaaaaa\nb\nc', face, region, width, { align: 'left', stand: 'top', cap: 14, turn: 0 }).overflow).toBe(true)
    expect(layoutCreatorNote('aa', face, region, width).lines).toEqual([{ text: 'aa', width: 20, baseline: 120 }])
  })
})
