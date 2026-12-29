// The sender fingerprint describes the postcard only, never the table it lies
// on, and "already sent" keeps the full inlier-ratio floor. Runs the vendored
// OpenCV.js; the localizer mask is scripted.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as S3 from '../src/scan/s3/frozenMatcher'
import { produceFrontStillFingerprint } from '../src/scan/frontStillProducer'
import { parseSiftFingerprint } from '../src/scan/siftFingerprint'

const matcher = vi.hoisted(() => ({ cv: null as unknown, mask: null as Uint8Array | null }))
vi.mock('../src/scan/s3/s3Assets', () => ({
  loadFrozenMatcher: async () => ({ cv: matcher.cv, vocabulary: null, localizer: async () => ({ mask: () => matcher.mask }) }),
}))

const W = 720, H = 960
const CARD = [160, 200, 560, 800] as const
let cv: S3.Cv

beforeAll(async () => {
  const file = fileURLToPath(new URL('../public/opencv/opencv.js', import.meta.url))
  const wasmBinary = readFileSync(fileURLToPath(new URL('../public/opencv/opencv_js.wasm', import.meta.url)))
  const module = { exports: {} as S3.Cv }
  const host = globalThis as { Module?: unknown }
  host.Module = { wasmBinary }
  try {
    new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(file, 'utf8'))(
      module, module.exports, createRequire(import.meta.url), '.', file)
    cv = module.exports
    if (typeof cv.then === 'function') cv = await cv
    if (typeof cv.Mat !== 'function') await new Promise<void>((resolve) => { cv.onRuntimeInitialized = resolve })
  } finally {
    delete host.Module
  }
  matcher.cv = cv
}, 60_000)

function random(seed: number): () => number {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const inCard = (x: number, y: number, grow = 0) => x >= CARD[0] - grow && x < CARD[2] + grow && y >= CARD[1] - grow && y < CARD[3] + grow
const mask = (inside: (x: number, y: number) => boolean) => Uint8Array.from({ length: W * H }, (_, i) => (inside(i % W, Math.floor(i / W)) ? 1 : 0))

/** Blocky noise card on a blocky noise table, as BGR (or RGBA) bytes. */
function photo(cardSeed: number, tableSeed: number, channels: 3 | 4 = 3): Uint8Array {
  const cells = (seed: number) => { const r = random(seed); return Uint8Array.from({ length: 200 * 200 }, () => r() * 256) }
  const card = cells(cardSeed), table = cells(tableSeed)
  const out = new Uint8Array(W * H * channels).fill(255)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    out.fill((inCard(x, y) ? card : table)[Math.floor(y / 7) * 200 + Math.floor(x / 7)]!, (y * W + x) * channels, (y * W + x) * channels + 3)
  }
  return out
}

function withMat<T>(bytes: Uint8Array, use: (mat: S3.Cv) => T): T {
  const mat = new cv.Mat(H, W, cv.CV_8UC3)
  try {
    mat.data.set(bytes)
    return use(mat)
  } finally {
    mat.delete()
  }
}

const sender = (cardSeed: number, tableSeed: number, m: Uint8Array | null) => withMat(photo(cardSeed, tableSeed), (mat) => S3.senderFeatures(cv, mat, m))

function vocabulary(): S3.Vocabulary {
  const r = random(9)
  return S3.createVocabulary(cv, Float32Array.from({ length: 1024 * 129 }, (_, i) => (i < 1024 * 128 ? r() * 0.1 : 1)))
}

/** `consistent` of `total` shared descriptors sit where one shift puts them; the rest are scattered. */
function pair(total: number, consistent: number): [S3.Features, S3.Features] {
  const r = random(5)
  const descriptors = Uint8Array.from({ length: total * 128 }, () => r() * 256)
  const a = Float32Array.from({ length: total * 2 }, () => r() * 380 + 10)
  const b = a.map((v, i) => (i / 2 < consistent ? v + 5 : r() * 380 + 10))
  const of = (xy: Float32Array): S3.Features => ({ xy, descriptors, width: 400, height: 400, originX: 0, originY: 0, frameWidth: 400, frameHeight: 400 })
  return [of(a), of(b)]
}

describe('one postcard per recipient', () => {
  it('never lets the decisive-winner relaxation decide sameCard', () => {
    const words = vocabulary()
    try {
      const [earlier, fresh] = pair(100, 72)
      const refs = [S3.reference('r', earlier, words)]
      const relaxed = S3.match(cv, fresh, refs, words, 1)
      expect(relaxed.best!.inlierRatio).toBeGreaterThanOrEqual(0.6)
      expect(relaxed.best!.inlierRatio).toBeLessThan(0.85)
      expect(relaxed.accepted).toBe(true) // a scan keeps the relaxation
      expect(S3.match(cv, fresh, refs, words, 1, false, false).accepted).toBe(false)
      expect(S3.sameCard(cv, fresh, earlier, words)).toBe(false)
      const [again, same] = pair(100, 96)
      expect(S3.sameCard(cv, same, again, words)).toBe(true)
    } finally {
      words.delete()
    }
  })
})

describe('sender card', () => {
  it('keeps the table out even when the mask bleeds past the card', () => {
    const bleeding = mask((x, y) => inCard(x, y, 6)) // inside the 2.5% inset of a 400 px card
    const a = sender(1, 2, bleeding)!
    const b = sender(1, 3, bleeding)!
    expect(S3.featureCount(a)).toBeGreaterThan(200)
    expect(a.width).toBeLessThan(400)
    expect(a.height).toBeLessThan(600)
    // Not one keypoint or descriptor depends on what lies around the card.
    expect(Buffer.from(a.xy.buffer).equals(Buffer.from(b.xy.buffer))).toBe(true)
    expect(Buffer.from(a.descriptors).equals(Buffer.from(b.descriptors))).toBe(true)
  }, 30_000)

  it('describes nothing where something covers the card', () => {
    const f = sender(1, 2, mask((x, y) => inCard(x, y) && !(x >= 480 && y >= 700)))!
    for (let i = 0; i < f.xy.length; i += 2) {
      expect(f.xy[i]! + CARD[0] + 10 >= 472 && f.xy[i + 1]! + CARD[1] + 10 >= 692).toBe(false)
    }
  }, 30_000)

  it('still matches a recipient scan of the card, and no other card on the same table', () => {
    const words = vocabulary()
    try {
      const card = sender(1, 2, mask((x, y) => inCard(x, y, 3)))!
      const scan = withMat(photo(1, 7), (mat) => S3.recipientFeatures(cv, mat, mask((x, y) => inCard(x, y))))!
      expect(S3.match(cv, scan.features, [S3.reference('card', card, words)], words, scan.components, true).id).toBe('card')
      expect(S3.sameCard(cv, sender(4, 2, mask((x, y) => inCard(x, y)))!, card, words)).toBe(false)
    } finally {
      words.delete()
    }
  }, 30_000)

  it('a recipient scan never describes the table: not without a mask, not at the card\'s edge', () => {
    const scan = (m: Uint8Array | null) => withMat(photo(1, 7), (mat) => S3.recipientFeatures(cv, mat, m))
    expect(scan(null)).toBeNull()
    expect(scan(mask(() => false))).toBeNull()
    // The mask bleeds 6 px onto the table; every keypoint still lies on the card.
    const { features } = scan(mask((x, y) => inCard(x, y, 6)))!
    expect(S3.featureCount(features)).toBeGreaterThan(200)
    for (let i = 0; i < features.xy.length; i += 2) {
      expect(inCard(features.xy[i]! + features.originX, features.xy[i + 1]! + features.originY)).toBe(true)
    }
  }, 30_000)

  it.each([
    ['no mask', null],
    ['an empty mask', mask(() => false)],
    ['a speck', mask((x, y) => x >= 340 && x <= 380 && y >= 460 && y <= 500)],
    ['a card lying elsewhere', mask((x, y) => x < 300 && y < 400)],
    ['a strip of wood', mask((x, y) => y >= 400 && y <= 560 && x < 700)],
  ])('refuses %s', (_, m) => {
    expect(sender(1, 2, m)).toBeNull()
  })

  it('refuses a distorted or half-filled outline', () => {
    const straight = [{ x: 160, y: 200 }, { x: 560, y: 200 }, { x: 560, y: 800 }, { x: 160, y: 800 }]
    expect(S3.isSenderCard(straight, 240_000, W, H)).toBe(true)
    expect(S3.isSenderCard(straight, 120_000, W, H)).toBe(false)
    expect(S3.isSenderCard([{ x: 300, y: 200 }, { x: 420, y: 200 }, { x: 700, y: 900 }, { x: 20, y: 900 }], 280_000, W, H)).toBe(false)
  })
})

describe('sender capture', () => {
  const produce = () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, H >> 8, H & 255, W >> 8, W & 255, 1, 1, 0x11, 0, 0xff, 0xd9])
    return produceFrontStillFingerprint(
      { bytes: jpeg, width: W, height: H, userId: 'u', keyBundleId: 'k', directoryVersion: 'v' },
      { fence: () => true, decode: async () => ({ rgba: photo(1, 2, 4), width: W, height: H }) },
    )
  }

  it('fails closed on a table without a card', async () => {
    matcher.mask = null
    await expect(produce()).rejects.toMatchObject({ code: 'crop' })
  })

  it('fingerprints the localized card', async () => {
    matcher.mask = mask((x, y) => inCard(x, y))
    const wire = parseSiftFingerprint((await produce()).wire)
    expect(wire.canonicalWidthPx).toBeLessThan(400)
    expect(wire.keypoints.length).toBeGreaterThan(200)
  })
})
