import type { SongBandLayout } from './songBand'
import { centreOf, outline, type ArtShape } from './cardArt'
import type { SceneArt } from './cardScene'
import { bandLayout, placeCover, roundRadii } from './geometry'
import { paintCreatorNote } from './creatorNote'
import { SENDER_PREFIX, type PhotoShape, type Rect } from './model'
import { spineCopyPlacements, type Scene, type SceneDecor, type ScenePhoto } from './prepare'

export interface DrawableSource {
  width: number
  height: number
}

export type DrawOp =
  | { kind: 'paper' }
  | { kind: 'art'; layer: 'under' | 'over' }
  | { kind: 'decor'; index: number }
  | { kind: 'photo'; contentId: string; shape: PhotoShape }
  | { kind: 'note' }
  | { kind: 'music-background'; transparent: boolean }
  | { kind: 'music-artwork' }
  | { kind: 'music-text' }
  | { kind: 'music-play' }
  | { kind: 'provenance'; index: number }

/**
 * Frozen draw order from CollagePainter.drawList.
 * Print-plane shadow stays on the scene and is not an operation: the current
 * Android canvas paints fill and border only.
 */
export function drawList(scene: Scene, images: ReadonlyMap<string, DrawableSource>): DrawOp[] | null {
  if (!drawable(scene, images)) return null
  const ops: DrawOp[] = [{ kind: 'paper' }]
  scene.decor.forEach((_, index) => ops.push({ kind: 'decor', index }))
  if (scene.art && scene.art.under.length > 0) ops.push({ kind: 'art', layer: 'under' })
  for (const photo of scene.photos) ops.push({ kind: 'photo', contentId: photo.contentId, shape: photo.shape })
  if (scene.art && scene.art.over.length > 0) ops.push({ kind: 'art', layer: 'over' })
  if (scene.note) ops.push({ kind: 'note' })
  if (scene.music) ops.push({ kind: 'music-background', transparent: scene.music.transparentBackground })
  if (scene.artwork) ops.push({ kind: 'music-artwork' })
  if (scene.music) {
    ops.push({ kind: 'music-text' })
    if (scene.artwork === null && scene.music.playRegion && !scene.music.band) ops.push({ kind: 'music-play' })
  }
  scene.provenance.forEach((_, index) => ops.push({ kind: 'provenance', index }))
  return ops
}

/** What the canvas actually strokes for a decor plane. Shadow is omitted. */
export function decorStroke(decor: SceneDecor): { background: number; border: number | null; borderWidth: number } {
  return { background: decor.background, border: decor.border, borderWidth: decor.borderWidth }
}

export interface PaintImage extends DrawableSource {
  source: CanvasImageSource
}

export function paintScene(
  context: CanvasRenderingContext2D,
  scene: Scene,
  images: ReadonlyMap<string, PaintImage>,
  artwork: PaintImage | null,
  /** Backing pixels per composition unit; the layout itself never changes. */
  scale = 1,
  /** The reader's own word for the sealed "From ": it changes what is drawn, never the scene. */
  from: string | null = null,
  /** This photo's frame is left clear, in its exact turned and cut shape; whatever the card draws over it stays. */
  hole: string | null = null,
): boolean {
  const sources = new Map<string, DrawableSource>()
  for (const [id, image] of images) sources.set(id, image)
  const ops = drawList(scene, sources)
  if (!ops) return false
  context.setTransform(scale, 0, 0, scale, 0, 0)
  context.clearRect(0, 0, scene.canvasWidth, scene.canvasHeight)
  for (const op of ops) {
    // Pack 5 turns the whole band and may round it.
    const band = scene.art && scene.music && op.kind.startsWith('music-') ? scene.music.region : null
    if (band !== null) {
      context.save()
      if (scene.art!.turns.music !== 0) turn(context, band, scene.art!.turns.music)
      if (scene.art!.bandRadius > 0) {
        context.beginPath()
        context.roundRect(band.x, band.y, band.width, band.height, scene.art!.bandRadius)
        context.clip()
      }
    }
    if (op.kind === 'paper') {
      fill(context, scene.paper, { x: 0, y: 0, width: scene.canvasWidth, height: scene.canvasHeight })
    } else if (op.kind === 'decor') {
      const decor = scene.decor[op.index]
      if (!decor) return false
      const stroke = decorStroke(decor)
      fill(context, stroke.background, decor.region)
      if (stroke.border !== null) strokeRect(context, stroke.border, decor.region, stroke.borderWidth)
    } else if (op.kind === 'art' && scene.art) {
      for (const shape of scene.art[op.layer]) paintArt(context, scene, scene.art, shape)
    } else if (op.kind === 'photo') {
      const photo = scene.photos.find((item) => item.contentId === op.contentId)
      const image = images.get(op.contentId)
      if (!photo || !image) return false
      context.save()
      enterPhotoFrame(context, scene.grammarId, photo)
      if (photo.contentId === hole) {
        context.globalCompositeOperation = 'destination-out'
        context.fillStyle = '#000'
        context.fillRect(photo.destination.x, photo.destination.y, photo.destination.width, photo.destination.height)
        context.restore()
        continue
      }
      context.drawImage(
        image.source,
        photo.source.x, photo.source.y, photo.source.width, photo.source.height,
        photo.destination.x, photo.destination.y, photo.destination.width, photo.destination.height,
      )
      if (photo.mono) monochrome(context, photo.destination)
      context.restore()
    } else if (op.kind === 'note' && scene.note) {
      // T243: draw the SAME canonical wrapped rows the sealed region was
      // measured with (one `fillText` per row at its laid-out baseline).
      // A note scene without the layout (creator presentation scenes use
      // their own overlay) keeps the legacy single-line path.
      if (scene.note.noteLayout) {
        paintCreatorNote(
          context,
          scene.note.noteLayout,
          {
            font: scene.note.family,
            weight: scene.note.weight,
            italic: scene.note.italic,
            size: scene.note.size,
            line: scene.note.line,
          },
          scene.note.region,
          scene.note.color,
        )
      } else {
        writeText(context, scene.note.text, scene.note.region, scene.note, scene.note.color, false)
      }
    } else if (op.kind === 'music-background' && scene.music) {
      if (op.transparent) {
        context.fillStyle = css(scene.music.color)
        context.fillRect(scene.music.region.x, scene.music.region.y, scene.music.region.width, 1)
      } else {
        fill(context, scene.music.background, scene.music.region)
      }
    } else if (op.kind === 'music-artwork' && scene.artwork) {
      paintCover(context, scene, artwork)
    } else if (op.kind === 'music-text' && scene.music) {
      if (scene.music.band) paintSongBand(context, scene.music, scene.music.band)
      else if (scene.music.vertical) paintSpine(context, scene)
      else writeText(context, scene.music.text, scene.music.copyRegion, scene.music, scene.music.color, true)
    } else if (op.kind === 'music-play' && scene.music?.playRegion) {
      paintPlay(context, scene.music.playRegion, scene.music)
    } else if (op.kind === 'provenance') {
      const mark = scene.provenance[op.index]
      if (!mark) return false
      for (const part of mark.parts ?? [mark]) paintMark(context, part, shownMark(part, from))
    }
    if (band !== null) context.restore()
  }
  return true
}

function drawable(scene: Scene, images: ReadonlyMap<string, DrawableSource>): boolean {
  if (scene.photos.length === 0) return false
  const ids = scene.photos.map((photo) => photo.contentId)
  const keys = [...images.keys()]
  if (keys.length !== ids.length || !ids.every((id) => images.has(id))) return false
  return scene.photos.every((photo) => {
    const image = images.get(photo.contentId)
    if (!image) return false
    const source = photo.source
    return image.width > 0 && image.height > 0
      && source.x >= 0 && source.y >= 0 && source.width > 0 && source.height > 0
      && source.x + source.width <= image.width && source.y + source.height <= image.height
      && photo.destination.width > 0 && photo.destination.height > 0
  })
}

function paintCover(context: CanvasRenderingContext2D, scene: Scene, artwork: PaintImage | null): void {
  const region = scene.artwork?.region
  if (!region) return
  const track = scene.music
  if (!artwork) {
    fill(context, scene.artwork?.background ?? scene.sound, region)
    return
  }
  if (!track) {
    contain(context, artwork, region)
    return
  }
  if (track.band) {
    if (track.band.cover) cover(context, artwork, track.band.cover)
    return
  }
  const placement = placeCover(region, scene.grammarId, track.mode)
  if (!placement) return
  if (placement.fit === 'cover') cover(context, artwork, placement.cover)
  else contain(context, artwork, placement.cover)
}

function contain(context: CanvasRenderingContext2D, image: PaintImage, box: Rect): void {
  const scale = Math.min(box.width / image.width, box.height / image.height)
  const width = Math.round(image.width * scale)
  const height = Math.round(image.height * scale)
  if (width < 1 || height < 1) return
  context.drawImage(
    image.source, 0, 0, image.width, image.height,
    box.x + Math.floor((box.width - width) / 2),
    box.y + Math.floor((box.height - height) / 2),
    width, height,
  )
}

function cover(context: CanvasRenderingContext2D, image: PaintImage, box: Rect): void {
  const scale = Math.max(box.width / image.width, box.height / image.height)
  const srcW = Math.min(image.width, Math.round(box.width / scale))
  const srcH = Math.min(image.height, Math.round(box.height / scale))
  if (srcW < 1 || srcH < 1) return
  context.drawImage(
    image.source,
    Math.floor((image.width - srcW) / 2),
    Math.floor((image.height - srcH) / 2),
    srcW, srcH,
    box.x, box.y, box.width, box.height,
  )
}

function paintSpine(context: CanvasRenderingContext2D, scene: Scene): void {
  const track = scene.music
  if (!track) return
  const band = bandLayout(scene.grammarId, track.mode, track.region.height)
  const title = track.title.trim() === '' ? 0 : textWidth(context, track.title, track)
  const artistFace = { family: 'StudySans', size: 11, weight: 400, italic: false, line: 13 }
  const artist = track.artist.trim() === '' ? 0 : textWidth(context, track.artist, artistFace)
  const place = spineCopyPlacements(track.region, band, title, track.line, artistFace.line)
  if (title > 0) rotated(context, place.title.x + place.title.width, place.title.y, () => {
    context.fillStyle = css(track.color)
    context.font = fontOf(track)
    context.fillText(track.title, 0, track.size)
  })
  if (artist > 0) rotated(context, place.artist.x + place.artist.width, place.artist.y, () => {
    context.fillStyle = css(track.color)
    context.font = fontOf(artistFace)
    context.fillText(track.artist, 0, artistFace.size)
  })
}

/** The 9 November 2026 song band: runs, divider and play control from the shared layout. */
function paintSongBand(context: CanvasRenderingContext2D, track: NonNullable<Scene['music']>, band: SongBandLayout): void {
  context.fillStyle = css(track.color)
  if (band.divider) context.fillRect(band.divider.x, band.divider.y, band.divider.width, band.divider.height)
  for (const run of band.runs) {
    context.font = fontOf(run.face)
    context.fillStyle = css(track.color)
    if (run.vertical) {
      // Reads bottom to top: the line box spans x .. x + line, the run ends at y.
      rotated(context, run.x, run.y, () => {
        context.rotate(-Math.PI / 2)
        context.fillText(run.text, 0, run.face.size)
      }, false)
    } else {
      context.fillText(run.text, run.x, run.y + run.face.size)
    }
  }
  for (const bar of band.bars ?? []) pill(context, bar)
  if (band.mic) paintMic(context, band.mic, track.color)
  const play = band.play
  const cx = play.x + play.width / 2
  const cy = play.y + play.height / 2
  const radius = Math.min(play.width, play.height) / 2
  const triangle = (size: number, color: number) => {
    context.beginPath()
    context.fillStyle = css(color)
    context.moveTo(cx - size * 0.36, cy - size * 0.5)
    context.lineTo(cx + size * 0.5, cy)
    context.lineTo(cx - size * 0.36, cy + size * 0.5)
    context.closePath()
    context.fill()
  }
  if (band.playStyle === 'glyph') {
    triangle(Math.min(play.width, play.height), track.color)
  } else if (band.playStyle === 'ring') {
    context.beginPath()
    context.strokeStyle = css(track.color)
    context.lineWidth = 2
    context.arc(cx, cy, radius - 1, 0, Math.PI * 2)
    context.stroke()
    triangle(radius * 0.7, track.color)
  } else {
    context.beginPath()
    context.fillStyle = css(track.color)
    context.arc(cx, cy, radius, 0, Math.PI * 2)
    context.fill()
    triangle(radius * 0.7, track.background)
  }
}

/** One waveform bar: a rectangle with fully rounded ends, in the current fill. */
function pill(context: CanvasRenderingContext2D, bar: { x: number; y: number; width: number; height: number }): void {
  const radius = Math.min(bar.width, bar.height) / 2
  context.beginPath()
  if (bar.width >= bar.height) {
    context.arc(bar.x + radius, bar.y + radius, radius, Math.PI / 2, Math.PI * 1.5)
    context.arc(bar.x + bar.width - radius, bar.y + radius, radius, -Math.PI / 2, Math.PI / 2)
  } else {
    context.arc(bar.x + radius, bar.y + radius, radius, Math.PI, 0)
    context.arc(bar.x + radius, bar.y + bar.height - radius, radius, 0, Math.PI)
  }
  context.closePath()
  context.fill()
}

/** The microphone of the app's icons (24-unit grid, 1.7 stroke) at the box's size. */
function paintMic(context: CanvasRenderingContext2D, box: { x: number; y: number; width: number; height: number }, color: number): void {
  const unit = box.width / 24
  const at = (x: number, y: number): [number, number] => [box.x + x * unit, box.y + y * unit]
  context.save()
  context.strokeStyle = css(color)
  context.lineWidth = Math.max(1, 2.2 * unit)
  context.lineCap = 'round'
  context.beginPath()
  // The capsule: x 9..15, y 3..14, ends rounded.
  context.arc(...at(12, 6), 3 * unit, Math.PI, 0)
  context.lineTo(...at(15, 11))
  context.arc(...at(12, 11), 3 * unit, 0, Math.PI)
  context.closePath()
  context.stroke()
  context.beginPath()
  context.arc(...at(12, 11), 7 * unit, 0, Math.PI)
  context.moveTo(...at(12, 18))
  context.lineTo(...at(12, 21))
  context.stroke()
  context.restore()
}

/** The sender's mark with "From " in the reader's language; every other mark as it was sealed. */
export function shownMark(mark: Pick<Scene['provenance'][number], 'kind' | 'text'>, from: string | null): string {
  return from && mark.kind === 'sender' && mark.text.startsWith(SENDER_PREFIX) ? `${from} ${mark.text.slice(SENDER_PREFIX.length)}` : mark.text
}

/**
 * Android `CollageCanvas` provenance: the mark set in its sealed face with
 * brand tracking, placed along its reading direction by its alignment;
 * vertical-up turns -90° about the box's bottom-left, vertical-down +90°
 * about its top-right. Horizontal marks are clipped to their box.
 */
function paintMark(context: CanvasRenderingContext2D, mark: Scene['provenance'][number], text = mark.text): void {
  const { region } = mark
  const horizontal = mark.orientation === 'horizontal'
  const baseline = mark.setting?.baseline ?? mark.size
  context.save()
  if (mark.setting && mark.setting.turn !== 0) turn(context, region, mark.setting.turn)
  if (horizontal) {
    // Pack 5 checks the width and centres on the capitals, so its marks are not cut to the box.
    if (!mark.setting) {
      context.beginPath()
      context.rect(region.x, region.y, region.width, region.height)
      context.clip()
    }
    context.translate(region.x, region.y)
  } else if (mark.orientation === 'vertical-up') {
    context.translate(region.x, region.y + region.height)
    context.rotate(-Math.PI / 2)
  } else {
    context.translate(region.x + region.width, region.y)
    context.rotate(Math.PI / 2)
  }
  context.fillStyle = css(mark.color)
  context.font = fontOf(mark)
  const spacing = mark.tracking * mark.size
  const glyphs = [...text]
  const natural = Math.ceil(context.measureText(text).width + spacing * glyphs.length)
  const room = horizontal ? region.width : region.height
  // The sealed text was checked to fit; a longer word for "From" is drawn narrower rather than cut.
  const squeeze = text !== mark.text && natural > room ? room / natural : 1
  const lead = Math.max(0, room - natural * squeeze) * alignShare(mark.align)
  if (squeeze < 1) {
    context.translate(lead, 0)
    context.scale(squeeze, 1)
  }
  const start = squeeze < 1 ? 0 : lead
  if (spacing === 0) {
    context.fillText(text, start, baseline)
  } else {
    // Android's letterSpacing puts half the space before each glyph and half after.
    let prefix = ''
    glyphs.forEach((glyph, index) => {
      context.fillText(glyph, start + context.measureText(prefix).width + spacing * (index + 0.5), baseline)
      prefix += glyph
    })
  }
  context.restore()
}

/** Where a mark sits in the free length of its box. */
export function alignShare(align: Scene['provenance'][number]['align']): number {
  return align === 'right' ? 1 : align === 'center' ? 0.5 : 0
}

function paintPlay(context: CanvasRenderingContext2D, region: Rect, track: Scene['music']): void {
  if (!track) return
  const foreground = track.transparentBackground ? track.color : track.background
  const background = track.transparentBackground ? null : track.color
  const centerX = region.x + region.width / 2
  const centerY = region.y + region.height / 2
  const radius = Math.min(region.width, region.height) / 2
  if (background !== null) {
    context.beginPath()
    context.fillStyle = css(background)
    context.arc(centerX, centerY, radius, 0, Math.PI * 2)
    context.fill()
  }
  context.beginPath()
  context.fillStyle = css(foreground)
  context.moveTo(centerX - radius * 0.25, centerY - radius * 0.43)
  context.lineTo(centerX + radius * 0.47, centerY)
  context.lineTo(centerX - radius * 0.25, centerY + radius * 0.43)
  context.closePath()
  context.fill()
}

function writeText(
  context: CanvasRenderingContext2D,
  text: string,
  region: Rect,
  face: { family: string; size: number; weight: number; italic: boolean; line: number },
  color: number,
  preserveBreaks: boolean,
): void {
  context.save()
  context.beginPath()
  context.rect(region.x, region.y, region.width, region.height)
  context.clip()
  context.fillStyle = css(color)
  context.font = fontOf(face)
  const lines = preserveBreaks ? text.split('\n') : [text]
  lines.forEach((line, index) => {
    context.fillText(line, region.x, region.y + face.size + index * face.line)
  })
  context.restore()
}

/** Turns what follows clockwise about the middle of `region`. */
function turn(context: CanvasRenderingContext2D, region: Rect, degrees: number): void {
  const [x, y] = centreOf(region)
  context.translate(x, y)
  context.rotate((degrees * Math.PI) / 180)
  context.translate(-x, -y)
}

function trace(context: CanvasRenderingContext2D, points: readonly number[]): void {
  context.beginPath()
  for (let i = 0; i < points.length; i += 2) {
    if (i === 0) context.moveTo(points[0]!, points[1]!)
    else context.lineTo(points[i]!, points[i + 1]!)
  }
  context.closePath()
}

function clipPolygon(context: CanvasRenderingContext2D, region: Rect, clip: readonly number[]): void {
  trace(context, clip.map((v, i) => i % 2 === 0 ? region.x + v * region.width : region.y + v * region.height))
  context.clip()
}

/** Cuts the context to a photo's frame as the card shows it: turned, then clipped to its outline or shape. */
export function enterPhotoFrame(context: CanvasRenderingContext2D, grammar: string, photo: ScenePhoto): void {
  if (photo.rotationDeg) turn(context, photo.destination, photo.rotationDeg)
  if (photo.clip) clipPolygon(context, photo.destination, photo.clip)
  else clipShape(context, grammar, photo.destination, photo.shape)
}

/** The same frame as a path to stroke, after {@link enterPhotoFrame} has cut the context to it. */
export function tracePhotoFrame(context: CanvasRenderingContext2D, grammar: string, photo: ScenePhoto): void {
  if (photo.clip) trace(context, outline(photo.destination, photo.clip, 0))
  else shapePath(context, grammar, photo.destination, photo.shape)
}

/** Black and white, a touch brighter, over the clip already set; Android uses the same weights in a colour matrix. */
export function monochrome(context: CanvasRenderingContext2D, region: Rect): void {
  const mode = context.globalCompositeOperation
  context.globalCompositeOperation = 'saturation'
  context.fillStyle = '#808080'
  context.fillRect(region.x, region.y, region.width, region.height)
  context.globalCompositeOperation = 'color-dodge'
  context.fillStyle = '#131313'
  context.fillRect(region.x, region.y, region.width, region.height)
  context.globalCompositeOperation = mode
}

/** The light table's glow: an ellipse 78% of the card each way about 50%, 36%. */
const GLOW = { x: 180, y: 230.4, rx: 280.8, ry: 499.2 }

function paintArt(context: CanvasRenderingContext2D, scene: Scene, art: SceneArt, shape: ArtShape): void {
  context.save()
  if (shape.kind === 'polygon') {
    context.fillStyle = css(art.inks[shape.fill])
    context.globalAlpha = shape.alpha
    trace(context, shape.points)
    context.fill()
  } else if (shape.kind === 'slab') {
    const [x, y, width, height] = shape.box as [number, number, number, number]
    context.fillStyle = css(art.inks[shape.fill])
    context.globalAlpha = shape.alpha
    context.translate(shape.pivot[0]!, shape.pivot[1]!)
    context.rotate((shape.turn * Math.PI) / 180)
    context.translate(-shape.pivot[0]!, -shape.pivot[1]!)
    context.beginPath()
    context.roundRect(x, y, width, height, shape.radius)
    context.fill()
  } else if (shape.kind === 'fold') {
    const ys = shape.points.filter((_, i) => i % 2 === 1)
    const light = context.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys))
    for (const [stop, color] of shape.lit ? LIT_FOLD : DARK_FOLD) light.addColorStop(stop, color)
    context.fillStyle = light
    trace(context, shape.points)
    context.fill()
  } else {
    const color = art.inks[shape.fill]
    const glow = context.createRadialGradient(0, 0, 0, 0, 0, 1)
    glow.addColorStop(0, css(color))
    glow.addColorStop(1, css(color & 0xffffff))
    context.fillStyle = glow
    context.translate(GLOW.x, GLOW.y)
    context.scale(GLOW.rx, GLOW.ry)
    context.fillRect(-GLOW.x / GLOW.rx, -GLOW.y / GLOW.ry, scene.canvasWidth / GLOW.rx, scene.canvasHeight / GLOW.ry)
  }
  context.restore()
}

/** Canvas gradients mix straight alpha, so the clear stop is given in both colours. */
const LIT_FOLD: Array<[number, string]> = [[0, 'rgba(255, 255, 255, 0.12)'], [0.5, 'rgba(255, 255, 255, 0)'], [0.5, 'rgba(0, 0, 0, 0)'], [1, 'rgba(0, 0, 0, 0.42)']]
const DARK_FOLD: Array<[number, string]> = [[0, 'rgba(0, 0, 0, 0.5)'], [0.45, 'rgba(0, 0, 0, 0.12)'], [0.8, 'rgba(0, 0, 0, 0)'], [0.8, 'rgba(255, 255, 255, 0)'], [1, 'rgba(255, 255, 255, 0.08)']]

function clipShape(context: CanvasRenderingContext2D, grammar: string, region: Rect, shape: PhotoShape): void {
  shapePath(context, grammar, region, shape)
  context.clip()
}

function shapePath(context: CanvasRenderingContext2D, grammar: string, region: Rect, shape: PhotoShape): void {
  context.beginPath()
  if (shape === 'ellipse') {
    context.ellipse(
      region.x + region.width / 2,
      region.y + region.height / 2,
      region.width / 2,
      region.height / 2,
      0, 0, Math.PI * 2,
    )
  } else if (shape === 'round') {
    const radii = roundRadii(grammar, region.width, region.height)
    context.roundRect(region.x, region.y, region.width, region.height, [
      { x: radii[0] ?? 0, y: radii[1] ?? 0 },
      { x: radii[2] ?? 0, y: radii[3] ?? 0 },
      { x: radii[4] ?? 0, y: radii[5] ?? 0 },
      { x: radii[6] ?? 0, y: radii[7] ?? 0 },
    ])
  } else {
    context.rect(region.x, region.y, region.width, region.height)
  }
}

function fill(context: CanvasRenderingContext2D, color: number, region: Rect): void {
  context.fillStyle = css(color)
  context.fillRect(region.x, region.y, region.width, region.height)
}

function strokeRect(context: CanvasRenderingContext2D, color: number, region: Rect, width: number): void {
  context.strokeStyle = css(color)
  context.lineWidth = width
  context.strokeRect(region.x + width / 2, region.y + width / 2, region.width - width, region.height - width)
}

function fontOf(face: { family: string; size: number; weight: number; italic: boolean }): string {
  return `${face.italic ? 'italic' : 'normal'} ${face.weight} ${face.size}px ${face.family}`
}

function textWidth(context: CanvasRenderingContext2D, text: string, face: { family: string; size: number; weight: number; italic: boolean }): number {
  context.font = fontOf(face)
  return context.measureText(text).width
}

function rotated(context: CanvasRenderingContext2D, x: number, y: number, draw: () => void, turn = true): void {
  context.save()
  context.translate(x, y)
  if (turn) context.rotate(Math.PI / 2)
  draw()
  context.restore()
}

export function css(color: number): string {
  const value = color >>> 0
  return `rgba(${(value >>> 16) & 255}, ${(value >>> 8) & 255}, ${value & 255}, ${((value >>> 24) & 255) / 255})`
}
