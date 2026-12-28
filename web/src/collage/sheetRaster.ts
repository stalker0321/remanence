/** The composition stays 360×640; only the bitmap behind it gets denser. */
export interface SheetRaster { width: number; height: number; scale: number }

interface SheetSize { canvasWidth: number; canvasHeight: number }

const MAX_SCALE = 3
/** Saved and shared pictures are always 1080×1920, whatever the screen. */
export const EXPORT_SCALE = 3

/** Backing size for a screen density, 1× to 3×, on whole pixels in both directions. */
export function sheetRaster(sheet: SheetSize, density: number | undefined): SheetRaster {
  const wanted = Math.min(Math.max(density || 1, 1), MAX_SCALE)
  // 360×640 is 40 × (9×16): steps of 1/40 keep both sides whole and the ratio exact.
  const scale = Math.round(wanted * 40) / 40
  return { width: Math.round(sheet.canvasWidth * scale), height: Math.round(sheet.canvasHeight * scale), scale }
}

/** Resizing also clears the bitmap and resets the context. */
export function sizeCanvas(canvas: HTMLCanvasElement, raster: { width: number; height: number }): void {
  canvas.width = raster.width
  canvas.height = raster.height
}

/** iOS keeps a detached canvas's memory until collection; an empty one costs nothing. */
export function freeCanvas(canvas: HTMLCanvasElement): void {
  sizeCanvas(canvas, { width: 0, height: 0 })
}

/**
 * Encodes the sheet at export size. A 3× screen canvas already is that picture;
 * any other is painted once more off screen and freed straight after.
 */
export async function encodeSheet(
  shown: HTMLCanvasElement,
  sheet: SheetSize,
  ports: {
    createCanvas(): HTMLCanvasElement
    paint(context: CanvasRenderingContext2D, scale: number): Promise<boolean>
    encode(canvas: HTMLCanvasElement): Promise<Blob | null>
  },
): Promise<Blob | null> {
  const full = sheetRaster(sheet, EXPORT_SCALE)
  if (shown.width === full.width && shown.height === full.height) return ports.encode(shown)
  const canvas = ports.createCanvas()
  try {
    sizeCanvas(canvas, full)
    const context = canvas.getContext('2d')
    if (!context || !await ports.paint(context, full.scale)) return null
    return await ports.encode(canvas)
  } finally {
    freeCanvas(canvas)
  }
}
