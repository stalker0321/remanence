import { useLayoutEffect, useRef, useState } from 'react'
import { STAMP_INDEX, type BackFace, type Palette } from './postcardStamps'
import { RASTER_STAMP, drawFramedStamp, drawTintedMask, rasterPalette, stampBucket, stampPrint, useRasterImage } from './rasterArt'

const STAMP_FONT = '700 48px StudySerif'

/** True once the footer's face can be drawn; a canvas, unlike text, does not repaint itself when a font lands. */
function useStampFont(): boolean {
  const [ready, setReady] = useState(() => typeof document !== 'undefined' && document.fonts?.check(STAMP_FONT) === true)
  useLayoutEffect(() => {
    if (ready) return
    let live = true
    const done = () => { if (live) setReady(true) }
    void document.fonts?.load(STAMP_FONT).then(done, done)
    return () => { live = false }
  }, [ready])
  return ready
}

/** A generated stamp, framed and perforated in the card's inks. Until its picture lands the frame stands with an empty window. */
export function RasterStamp({ stamp, palette }: { stamp: NonNullable<BackFace['rasterStamp']>; palette: Palette }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const { image } = useRasterImage(stamp.url)
  const fontReady = useStampFont()
  const { url, label, price } = stamp
  useLayoutEffect(() => {
    const canvas = ref.current
    if (canvas === null) return
    const inks = rasterPalette(palette.ink === STAMP_INDEX.palettes.blue.ink ? 'blue' : 'front', palette)
    let drawn = 0
    const draw = () => {
      const bucket = stampBucket(canvas.clientWidth * (window.devicePixelRatio || 1))
      if (bucket === drawn) return
      drawn = bucket
      canvas.width = bucket
      canvas.height = (bucket * 4) / 3
      const ctx = canvas.getContext('2d')
      if (ctx === null) return
      if (image === null) drawFramedStamp(ctx, bucket, null, { label, price }, inks)
      else ctx.drawImage(stampPrint(url, image, { label, price }, inks, bucket, fontReady), 0, 0)
    }
    draw()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw)
    observer?.observe(canvas)
    return () => observer?.disconnect()
  }, [url, label, price, palette, image, fontReady])
  return <canvas ref={ref} className="raster-stamp" width={RASTER_STAMP.width} height={RASTER_STAMP.height} aria-hidden="true" data-raster={label} />
}

/**
 * The engraving's tone, as approved on the preview (its slider stood at 12%, December 2026). It is stronger than
 * the drawn plates' 0.08: those are pressed in three passes, this one is a single thin line. Android `RASTER_PLATE_TONE`.
 */
export const RASTER_PLATE_TONE = 0.12

/** A generated engraving in the card's ink. Blank until its mask lands. */
export function RasterPlate({ plate, ink, tone = RASTER_PLATE_TONE }: { plate: NonNullable<BackFace['rasterPlate']>; ink: string; tone?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const { image } = useRasterImage(plate.url)
  const { width, height } = plate.file
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (ctx && image !== null) drawTintedMask(ctx, image, width, height, ink)
  }, [image, ink, width, height])
  return <canvas ref={ref} className="card-back-plate card-back-raster" width={width} height={height} style={{ opacity: tone }} aria-hidden="true" data-tone={tone} />
}
