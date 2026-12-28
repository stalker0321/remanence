import { describe, expect, it, vi } from 'vitest'
import { paintScene, type PaintImage } from '../src/collage/paint'
import { prepare } from '../src/collage/prepare'
import { encodeSheet, sheetRaster } from '../src/collage/sheetRaster'
import { fitText, pressSheet } from './sheets'

const sheet = { canvasWidth: 360, canvasHeight: 640 }

describe('the opened card on dense screens', () => {
  it.each([[undefined, 360, 640], [0.8, 360, 640], [1, 360, 640], [2, 720, 1280], [3, 1080, 1920], [4, 1080, 1920]])(
    'density %s gives %i×%i', (density, width, height) => {
      expect(sheetRaster(sheet, density)).toMatchObject({ width, height })
    })

  it('keeps whole pixels and the exact shape at fractional densities', () => {
    for (const density of [1.1, 1.25, 1.5, 2.625, 2.75]) {
      const raster = sheetRaster(sheet, density)
      expect(raster.width * 16).toBe(raster.height * 9)
      expect(raster.width / raster.scale).toBeCloseTo(360, 6)
      expect(Math.abs(raster.scale - density)).toBeLessThanOrEqual(0.0125 + 1e-9)
    }
  })

  it('paints the same layout at every scale: only the base transform grows', async () => {
    const images = new Map<string, PaintImage>(['p1', 'p2', 'p3'].map((id) => [id, { source: {} as CanvasImageSource, width: 64, height: 48 }]))
    const ready = await prepare(await pressSheet(), 'hello', { title: 'Moon', artistDisplay: 'Ada' }, images, fitText)
    if (ready.kind !== 'ready') throw new Error(ready.reason)
    const paint = (scale?: number) => {
      const calls: unknown[][] = []
      const context = new Proxy({}, {
        get: (_, prop) => (...args: unknown[]) => { calls.push([prop, ...args]); return prop === 'measureText' ? { width: 10 } : undefined },
        set: () => true,
      }) as CanvasRenderingContext2D
      expect(paintScene(context, ready.scene, images, null, scale)).toBe(true)
      return calls
    }
    const [plain, dense] = [paint(), paint(3)]
    expect(plain[0]).toEqual(['setTransform', 1, 0, 0, 1, 0, 0])
    expect(dense[0]).toEqual(['setTransform', 3, 0, 0, 3, 0, 0])
    expect(dense.slice(1)).toEqual(plain.slice(1))
    expect(dense.filter(([name]) => name === 'setTransform')).toHaveLength(1)
  })
})

describe('the saved and shared picture', () => {
  const canvasOf = (width: number, height: number) => ({ width, height, getContext: () => ({}) }) as unknown as HTMLCanvasElement
  function setup(painted = true) {
    const made = canvasOf(300, 150)
    const sizes: number[][] = []
    const ports = {
      createCanvas: vi.fn(() => made),
      paint: vi.fn(async () => painted),
      encode: vi.fn(async (canvas: HTMLCanvasElement) => { sizes.push([canvas.width, canvas.height]); return new Blob(['png']) }),
    }
    return { made, sizes, ports }
  }

  it.each([[360, 640], [720, 1280]])('is 1080×1920 from a %i×%i screen canvas, and the spare canvas is freed', async (width, height) => {
    const { made, sizes, ports } = setup()
    expect(await encodeSheet(canvasOf(width, height), sheet, ports)).not.toBeNull()
    expect(ports.paint).toHaveBeenCalledWith(expect.anything(), 3)
    expect(sizes).toEqual([[1080, 1920]])
    expect([made.width, made.height]).toEqual([0, 0])
  })

  it('reuses a 3× screen canvas as it is', async () => {
    const { sizes, ports } = setup()
    await encodeSheet(canvasOf(1080, 1920), sheet, ports)
    expect(ports.createCanvas).not.toHaveBeenCalled()
    expect(sizes).toEqual([[1080, 1920]])
  })

  it('saves nothing and frees the canvas when the repaint is refused or fails', async () => {
    const refused = setup(false)
    expect(await encodeSheet(canvasOf(360, 640), sheet, refused.ports)).toBeNull()
    expect(refused.ports.encode).not.toHaveBeenCalled()
    expect(refused.made.width).toBe(0)
    const broken = setup()
    broken.ports.encode.mockRejectedValue(new Error('no memory'))
    await expect(encodeSheet(canvasOf(360, 640), sheet, broken.ports)).rejects.toThrow('no memory')
    expect(broken.made.width).toBe(0)
  })
})
