/**
 * Frozen postcard matcher (S3), the web twin of Android's `FrozenMatcherS3`.
 *
 * Sender: decode -> ONNX visible-card mask over the whole photo -> rectified,
 * inset card -> 6x6 grid SIFT; no confident card means no fingerprint.
 * Recipient: decode -> centred 2:3 frame -> ONNX visible-card mask ->
 * foreground ROI -> grid SIFT with keypoint centres well inside the mask; no
 * card means no query.
 * Matching: soft TF-IDF over the frozen 1024-word vocabulary, top-8 shortlist,
 * ratio-tested unique matches, MAGSAC homography, projected-bbox checks, the
 * frozen floors, strict_combined, the card must reach the frame centre, and
 * the same postcard from several senders becomes a choice.
 *
 * Every OpenCV call goes through the injected `cv` (OpenCV.js), so the same
 * code runs in the browser and in Node parity checks.
 */

// OpenCV.js has no shipped typings for the parts used here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Cv = any

export const DECODE_MAX_SIDE = 960
export const TOP_K = 8
export const THRESHOLD = 12
export const MARGIN = 1.6
export const MAX_CENTRE_DISTANCE = 0.15
/** Decisive winner: may pass the strict gate with a lower inlier ratio. */
export const DECISIVE_MIN_SCORE = 40
export const DECISIVE_MIN_SEPARATION = 20
export const DECISIVE_MIN_INLIER_RATIO = 0.6
const GRID = 6
const PER_CELL = 45
const RATIO = 0.75
const USAC_MAGSAC = 38
const MIN_SCORE = 20
const MIN_INLIER_RATIO = 0.85
const MIN_COVERAGE = 0.2
const MAX_COMPONENTS = 1
const MULTI_MIN_COVERAGE = 0.5
const MULTI_MIN_INLIER_RATIO = 0.9
const LOCALIZER_SIZE = 320
const MEAN = [0.485, 0.456, 0.406]
const STD = [0.229, 0.224, 0.225]

/** Keypoint positions (x,y pairs) and uint8 SIFT rows, in their crop's pixels. */
export interface Features {
  readonly xy: Float32Array
  readonly descriptors: Uint8Array
  readonly width: number
  readonly height: number
  /** Recipient only: where the ROI sits in the 2:3 frame, and the frame size. */
  readonly originX: number
  readonly originY: number
  readonly frameWidth: number
  readonly frameHeight: number
}

export function featureCount(f: Features): number {
  return f.xy.length / 2
}

export interface Candidate {
  readonly id: string
  readonly finalScore: number
  readonly inliers: number
  readonly matches: number
  readonly inlierRatio: number
  readonly coverage: number
  readonly geometryVerified: boolean
  readonly centreDistance: number
}

export interface Decision {
  readonly baselineAccepted: boolean
  readonly accepted: boolean
  readonly id: string | null
  readonly best: Candidate | null
  /** The same postcard from several senders: the recipient chooses. */
  readonly ambiguousIds: readonly string[]
}

/** Python `round()`: half to even. */
export function pyRound(value: number): number {
  const floor = Math.floor(value)
  const diff = value - floor
  if (diff > 0.5) return floor + 1
  if (diff < 0.5) return floor
  return floor % 2 === 0 ? floor : floor + 1
}

// ---------------------------------------------------------------- decode

/** RGBA pixels -> BGR Mat with the longest side at most 960 (INTER_AREA). */
export function bgr960(cv: Cv, rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Cv {
  const src = new cv.Mat(height, width, cv.CV_8UC4)
  src.data.set(rgba)
  const bgr = new cv.Mat()
  cv.cvtColor(src, bgr, cv.COLOR_RGBA2BGR)
  src.delete()
  const scale = DECODE_MAX_SIDE / Math.max(width, height)
  if (scale >= 1) return bgr
  const out = new cv.Mat()
  cv.resize(bgr, out, new cv.Size(Math.round(width * scale), Math.round(height * scale)), 0, 0, cv.INTER_AREA)
  bgr.delete()
  return out
}

/** Frozen centred portrait 2:3 frame bounds (x0, y0, x1, y1). */
export function frameBounds(width: number, height: number): [number, number, number, number] {
  const frameWidth = Math.min(width * 0.6934, height * 0.78 * 2 / 3)
  const frameHeight = frameWidth * 3 / 2
  const x0 = pyRound((width - frameWidth) / 2)
  const y0 = pyRound((height - frameHeight) / 2)
  return [x0, y0, x0 + pyRound(frameWidth), y0 + pyRound(frameHeight)]
}

// ---------------------------------------------------------------- features

/** `vision.features` / `adapter.features_masked`: grid-selected SIFT, optionally centre-filtered. */
export function gridFeatures(cv: Cv, bgr: Cv, mask: Uint8Array | null = null, maskWidth = 0): Features {
  const gray = new cv.Mat()
  cv.cvtColor(bgr, gray, cv.COLOR_BGR2GRAY)
  const w = gray.cols
  const h = gray.rows
  const sift = new cv.SIFT(0, 3, 0.018, 12, 1.6)
  const detected = new cv.KeyPointVector()
  const none = new cv.Mat()
  const selectedVector = new cv.KeyPointVector()
  const descriptors = new cv.Mat()
  try {
    sift.detect(gray, detected, none)
    const all: { kp: Cv; index: number }[] = []
    for (let i = 0; i < detected.size(); i++) all.push({ kp: detected.get(i), index: i })
    all.sort((a, b) => b.kp.response - a.kp.response || a.index - b.index)
    const buckets = new Map<number, Cv[]>()
    for (const { kp } of all) {
      const cell = Math.min(GRID - 1, Math.floor(kp.pt.x * GRID / w)) * GRID + Math.min(GRID - 1, Math.floor(kp.pt.y * GRID / h))
      let group = buckets.get(cell)
      if (!group) { group = []; buckets.set(cell, group) }
      if (group.length < PER_CELL) group.push(kp)
    }
    let selected = [...buckets.values()].flat()
    if (mask) {
      const mh = mask.length / maskWidth
      selected = selected.filter((kp) => {
        const x = pyRound(kp.pt.x)
        const y = pyRound(kp.pt.y)
        return x >= 0 && x < maskWidth && y >= 0 && y < mh && mask[y * maskWidth + x] !== 0
      })
    }
    if (selected.length === 0) return emptyFeatures(w, h)
    for (const kp of selected) selectedVector.push_back(kp)
    sift.compute(gray, selectedVector, descriptors)
    const n = descriptors.rows
    if (n === 0) return emptyFeatures(w, h)
    const raw = descriptors.data32F as Float32Array
    const bytes = new Uint8Array(n * 128)
    for (let i = 0; i < n * 128; i++) bytes[i] = Math.min(255, Math.max(0, pyRound(raw[i]!)))
    const xy = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      const kp = selectedVector.get(i)
      xy[2 * i] = kp.pt.x
      xy[2 * i + 1] = kp.pt.y
    }
    return { xy, descriptors: bytes, width: w, height: h, originX: 0, originY: 0, frameWidth: w, frameHeight: h }
  } finally {
    gray.delete(); sift.delete(); detected.delete(); none.delete(); selectedVector.delete(); descriptors.delete()
  }
}

function emptyFeatures(w: number, h: number): Features {
  return { xy: new Float32Array(0), descriptors: new Uint8Array(0), width: w, height: h, originX: 0, originY: 0, frameWidth: w, frameHeight: h }
}

/** RootSIFT rows: L1-normalise then square-root, as a CV_32F Mat. */
function rooted(cv: Cv, descriptors: Uint8Array, count: number): Cv {
  const out = new Float32Array(count * 128)
  for (let i = 0; i < count; i++) {
    let sum = 0
    for (let j = 0; j < 128; j++) sum += descriptors[i * 128 + j]!
    const norm = Math.max(sum, 1e-12)
    for (let j = 0; j < 128; j++) out[i * 128 + j] = Math.sqrt(descriptors[i * 128 + j]! / norm)
  }
  const mat = new cv.Mat(count, 128, cv.CV_32F)
  ;(mat.data32F as Float32Array).set(out)
  return mat
}

// ---------------------------------------------------------------- sender crop

interface Pt { x: number; y: number }
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

function ordered(points: Pt[]): Pt[] {
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length
  const byAngle = [...points].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx))
  let start = 0
  for (let i = 1; i < byAngle.length; i++) if (byAngle[i]!.x + byAngle[i]!.y < byAngle[start]!.x + byAngle[start]!.y) start = i
  return byAngle.map((_, i) => byAngle[(start + i) % byAngle.length]!)
}

function rotatedRectPoints(rect: Cv): Pt[] {
  const angle = rect.angle * Math.PI / 180
  const b = Math.cos(angle) * 0.5
  const a = Math.sin(angle) * 0.5
  const { x: cx, y: cy } = rect.center
  const { width, height } = rect.size
  const p0 = { x: cx - a * height - b * width, y: cy + b * height - a * width }
  const p1 = { x: cx + a * height - b * width, y: cy - b * height - a * width }
  const p2 = { x: 2 * cx - p0.x, y: 2 * cy - p0.y }
  const p3 = { x: 2 * cx - p1.x, y: 2 * cy - p1.y }
  return [p0, p1, p2, p3]
}

function pointsMat(cv: Cv, points: Pt[]): Cv {
  return cv.matFromArray(points.length, 1, cv.CV_32FC2, points.flatMap((p) => [p.x, p.y]))
}

function grabCutQuad(cv: Cv, image: Cv): Pt[] | null {
  const width = image.cols
  const height = image.rows
  const smallW = Math.min(240, width)
  const smallH = Math.max(32, pyRound(height * smallW / width))
  const small = new cv.Mat()
  cv.resize(image, small, new cv.Size(smallW, smallH), 0, 0, cv.INTER_AREA)
  const mask = cv.Mat.zeros(smallH, smallW, cv.CV_8UC1)
  const bg = new cv.Mat()
  const fg = new cv.Mat()
  const fgMask = new cv.Mat(smallH, smallW, cv.CV_8UC1)
  const contours = new cv.MatVector()
  const hierarchy = new cv.Mat()
  const open = cv.Mat.ones(5, 5, cv.CV_8U)
  const close = cv.Mat.ones(9, 9, cv.CV_8U)
  try {
    cv.setRNGSeed(42)
    const insetX = Math.max(2, pyRound(smallW * 0.04))
    const insetY = Math.max(2, pyRound(smallH * 0.04))
    cv.grabCut(small, mask, new cv.Rect(insetX, insetY, smallW - 2 * insetX, smallH - 2 * insetY), bg, fg, 1, cv.GC_INIT_WITH_RECT)
    const m = mask.data as Uint8Array
    const f = fgMask.data as Uint8Array
    for (let i = 0; i < m.length; i++) f[i] = m[i] === cv.GC_FGD || m[i] === cv.GC_PR_FGD ? 255 : 0
    cv.morphologyEx(fgMask, fgMask, cv.MORPH_OPEN, open)
    cv.morphologyEx(fgMask, fgMask, cv.MORPH_CLOSE, close)
    cv.findContours(fgMask, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)
    let contour: Cv = null
    let contourArea = -1
    let boxMat: Cv = null
    try {
      for (let i = 0; i < contours.size(); i++) {
        const c = contours.get(i)
        const area = cv.contourArea(c)
        if (area > contourArea) {
          contour?.delete()
          contour = c
          contourArea = area
        } else {
          c.delete()
        }
      }
      if (!contour) return null
      const rect = cv.minAreaRect(contour)
      contour.delete()
      contour = null
      const areaFraction = contourArea / Math.max(1, smallW * smallH)
      if (areaFraction < 0.06 || areaFraction > 0.88) return null
      const box = rotatedRectPoints(rect)
      boxMat = pointsMat(cv, box)
      const boxArea = cv.contourArea(boxMat)
      boxMat.delete()
      boxMat = null
      if (boxArea <= 0 || contourArea / boxArea < 0.6) return null
      const sides = box.map((p, i) => dist(p, box[(i + 3) % 4]!))
      if (Math.max(...sides) / Math.max(Math.min(...sides), 1) > 5) return null
      const cx = box.reduce((s, p) => s + p.x, 0) / 4 / smallW
      const cy = box.reduce((s, p) => s + p.y, 0) / 4 / smallH
      if (Math.hypot(cx - 0.5, cy - 0.5) > 0.35) return null
      const sx = width / smallW
      const sy = height / smallH
      return ordered(box).map((p) => ({ x: p.x * sx, y: p.y * sy }))
    } finally {
      contour?.delete()
      boxMat?.delete()
    }
  } finally {
    small.delete(); mask.delete(); bg.delete(); fg.delete(); fgMask.delete(); contours.delete(); hierarchy.delete(); open.delete(); close.delete()
  }
}

/** Frozen reference only (parity runs): GrabCut silhouette -> rectified crop, else a copy of the image. */
export function autoCrop(cv: Cv, bgr: Cv): Cv {
  const corners = grabCutQuad(cv, bgr)
  if (!corners) return bgr.clone()
  const [tl, tr, br, bl] = corners as [Pt, Pt, Pt, Pt]
  const outW = Math.trunc(Math.max(dist(tr, tl), dist(br, bl)))
  const outH = Math.trunc(Math.max(dist(bl, tl), dist(br, tr)))
  if (Math.min(outW, outH) < 40) return bgr.clone()
  const src = pointsMat(cv, corners)
  const dst = pointsMat(cv, [{ x: 0, y: 0 }, { x: outW - 1, y: 0 }, { x: outW - 1, y: outH - 1 }, { x: 0, y: outH - 1 }])
  let transform: Cv = null
  const crop = new cv.Mat()
  try {
    transform = cv.getPerspectiveTransform(src, dst)
    cv.warpPerspective(bgr, crop, transform, new cv.Size(outW, outH))
    return crop
  } catch (error) {
    crop.delete()
    throw error
  } finally {
    src.delete(); dst.delete(); transform?.delete()
  }
}

/** Card outline from a visible-card mask, the twin of Android's `MaskQuad.fromMask`: ordered TL, TR, BR, BL. */
export function maskQuad(cv: Cv, mask: Uint8Array, width: number, height: number): Pt[] | null {
  const binary = new cv.Mat(height, width, cv.CV_8UC1)
  const contours = new cv.MatVector()
  const hierarchy = new cv.Mat()
  const hullMat = new cv.Mat()
  let contour: Cv = null
  let hull2f: Cv = null
  const approx = (epsilon: number): Pt[] => {
    const out = new cv.Mat()
    try {
      cv.approxPolyDP(hull2f, out, epsilon, true)
      const d = out.data32F as Float32Array
      return Array.from({ length: out.rows }, (_, i) => ({ x: d[2 * i]!, y: d[2 * i + 1]! }))
    } finally {
      out.delete()
    }
  }
  try {
    ;(binary.data as Uint8Array).set(mask)
    cv.findContours(binary, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)
    let largest = -1
    for (let i = 0; i < contours.size(); i++) {
      const c = contours.get(i)
      const area = cv.contourArea(c)
      if (area > largest) {
        contour?.delete()
        contour = c
        largest = area
      } else {
        c.delete()
      }
    }
    if (!contour) return null
    cv.convexHull(contour, hullMat, false, true)
    const d = hullMat.data32S as Int32Array
    const points = Array.from({ length: hullMat.rows }, (_, i) => ({ x: d[2 * i]!, y: d[2 * i + 1]! }))
    if (points.length < 4) return null
    hull2f = pointsMat(cv, points)
    const perimeter = cv.arcLength(hull2f, true)
    if (perimeter <= 0) return null
    const hullArea = Math.abs(shoelace(points))
    const detailed = approx(0.004 * perimeter)
    if (detailed.length >= 4) {
      const lengths = detailed.map((p, i) => dist(p, detailed[(i + 1) % detailed.length]!))
      const selected = lengths.map((_, i) => i).sort((a, b) => lengths[b]! - lengths[a]! || a - b).slice(0, 4).sort((a, b) => a - b)
      const lines = selected.map((i) => [detailed[i]!, detailed[(i + 1) % detailed.length]!] as const)
      const inferred = lines.map((line, i) => intersection(...lines[(i + 3) % 4]!, ...line)).filter((p): p is Pt => p !== null)
      if (inferred.length === 4) {
        const quad = ordered(inferred)
        const xs = points.map((p) => p.x), ys = points.map((p) => p.y)
        const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
        const margin = Math.max(maxX - minX, maxY - minY) * 0.75
        const sane = quad.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) && convex(quad) &&
          Math.abs(shoelace(quad)) >= hullArea * 0.85 &&
          quad.every((p) => p.x >= minX - margin && p.x <= maxX + margin && p.y >= minY - margin && p.y <= maxY + margin)
        if (sane) return quad
      }
    }
    let best: Pt[] | null = null
    for (let step = 0; step < 48; step++) {
      const candidate = approx((0.005 + (0.12 - 0.005) * step / 47) * perimeter)
      if (candidate.length === 4 && (best === null || Math.abs(shoelace(candidate)) > Math.abs(shoelace(best)))) best = candidate
    }
    return ordered(best ?? rotatedRectPoints(cv.minAreaRect(hull2f)))
  } finally {
    binary.delete(); contours.delete(); hierarchy.delete(); hullMat.delete(); contour?.delete(); hull2f?.delete()
  }
}

function intersection(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const denominator = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x)
  if (Math.abs(denominator) < 1e-6) return null
  const d1 = a.x * b.y - a.y * b.x
  const d2 = c.x * d.y - c.y * d.x
  return {
    x: (d1 * (c.x - d.x) - (a.x - b.x) * d2) / denominator,
    y: (d1 * (c.y - d.y) - (a.y - b.y) * d2) / denominator,
  }
}

/** Border trimmed off every side of a sender card, over its short edge: mask bleed never reaches the features. */
export const SENDER_INSET = 0.025
const SENDER_MIN_AREA = 0.06
const SENDER_MIN_FILL = 0.75
/** Longest over shortest side, and one side over the opposite one: past these the outline is not a card. */
const SENDER_MAX_ASPECT = 3
const SENDER_MAX_SKEW = 1.6
const SENDER_MIN_SIDE = 40

/** A card outline the sender clearly meant: it lies under the photo's centre and the mask fills it. */
export function isSenderCard(quad: readonly Pt[], maskArea: number, width: number, height: number): boolean {
  if (quad.length !== 4 || !convex([...quad]) || !contains([...quad], { x: width / 2, y: height / 2 })) return false
  if (maskArea < SENDER_MIN_AREA * width * height || maskArea < SENDER_MIN_FILL * Math.abs(shoelace([...quad]))) return false
  const [top, right, bottom, left] = quad.map((p, i) => dist(p, quad[(i + 1) % 4]!)) as [number, number, number, number]
  const cardW = Math.max(top, bottom)
  const cardH = Math.max(left, right)
  return Math.min(cardW, cardH) >= SENDER_MIN_SIDE &&
    Math.max(cardW, cardH) <= SENDER_MAX_ASPECT * Math.min(cardW, cardH) &&
    cardW <= SENDER_MAX_SKEW * Math.min(top, bottom) && cardH <= SENDER_MAX_SKEW * Math.min(left, right)
}

/** The mask's connected region under the image centre, else its largest one; null for an empty mask. */
function mainRegion(cv: Cv, mask: Uint8Array, width: number, height: number): { region: Uint8Array; area: number } | null {
  const m = new cv.Mat(height, width, cv.CV_8UC1)
  const labels = new cv.Mat()
  const stats = new cv.Mat()
  const centroids = new cv.Mat()
  try {
    ;(m.data as Uint8Array).set(mask)
    const count = cv.connectedComponentsWithStats(m, labels, stats, centroids, 8)
    const l = labels.data32S as Int32Array
    const areas = new Array<number>(count).fill(0)
    for (let i = 0; i < l.length; i++) areas[l[i]!]!++
    let chosen = l[(height >> 1) * width + (width >> 1)]!
    if (chosen === 0) for (let i = 1; i < count; i++) if (chosen === 0 || areas[i]! > areas[chosen]!) chosen = i
    if (chosen === 0) return null
    return { region: Uint8Array.from(l, (v) => (v === chosen ? 1 : 0)), area: areas[chosen]! }
  } finally {
    m.delete(); labels.delete(); stats.delete(); centroids.delete()
  }
}

/**
 * The card a capsule is made for: the localizer's region in the whole photo,
 * rectified to the card's own rectangle like the frozen `auto_crop`, minus
 * `SENDER_INSET` on every side, with keypoint centres kept inside the eroded
 * region. Null when the mask shows no confident card: the table around it must
 * never be described instead.
 */
export function senderFeatures(cv: Cv, bgr: Cv, mask: Uint8Array | null): Features | null {
  if (!mask) return null
  const width = bgr.cols
  const height = bgr.rows
  const main = mainRegion(cv, mask, width, height)
  if (!main) return null
  const quad = maskQuad(cv, main.region, width, height)
  if (!quad || !isSenderCard(quad, main.area, width, height)) return null
  const [tl, tr, br, bl] = quad as [Pt, Pt, Pt, Pt]
  const cardW = Math.trunc(Math.max(dist(tr, tl), dist(br, bl)))
  const cardH = Math.trunc(Math.max(dist(bl, tl), dist(br, tr)))
  const short = Math.min(cardW, cardH)
  const inset = Math.max(1, Math.ceil(SENDER_INSET * short))
  const size = new cv.Size(cardW - 2 * inset, cardH - 2 * inset)
  const src = pointsMat(cv, quad)
  const dst = pointsMat(cv, [
    { x: -inset, y: -inset }, { x: cardW - 1 - inset, y: -inset },
    { x: cardW - 1 - inset, y: cardH - 1 - inset }, { x: -inset, y: cardH - 1 - inset },
  ])
  const region = new cv.Mat(height, width, cv.CV_8UC1)
  const kernel = cv.Mat.ones(2 * inset + 1, 2 * inset + 1, cv.CV_8U)
  const crop = new cv.Mat()
  const cropMask = new cv.Mat()
  let transform: Cv = null
  try {
    ;(region.data as Uint8Array).set(main.region)
    cv.erode(region, region, kernel, new cv.Point(-1, -1), 1, cv.BORDER_CONSTANT, new cv.Scalar(0))
    transform = cv.getPerspectiveTransform(src, dst)
    cv.warpPerspective(bgr, crop, transform, size)
    cv.warpPerspective(region, cropMask, transform, size, cv.INTER_NEAREST)
    return gridFeatures(cv, crop, (cropMask.data as Uint8Array).slice(), cropMask.cols)
  } finally {
    src.delete(); dst.delete(); region.delete(); kernel.delete(); crop.delete(); cropMask.delete(); transform?.delete()
  }
}

// ---------------------------------------------------------------- recipient

/** The frozen ONNX card localizer, whichever runtime runs it. */
export interface Localizer {
  /** Visible-card mask (1 = card) for a BGR image, or null when empty. */
  mask(bgr: Cv): Uint8Array | null | Promise<Uint8Array | null>
  /** The network itself: a planar 1x3x320x320 BGR input to 320x320 logits. */
  logits?(input: Float32Array): Promise<Float32Array>
  /** Runs off the main thread, so the viewfinder may ask it again and again. */
  readonly background?: boolean
  delete?(): void
}

export interface Letterbox { newW: number; newH: number; padX: number; padY: number }

export function letterbox(width: number, height: number): Letterbox {
  const scale = Math.min(LOCALIZER_SIZE / width, LOCALIZER_SIZE / height)
  const newW = Math.max(1, pyRound(width * scale))
  const newH = Math.max(1, pyRound(height * scale))
  return { newW, newH, padX: Math.floor((LOCALIZER_SIZE - newW) / 2), padY: Math.floor((LOCALIZER_SIZE - newH) / 2) }
}

/** Interleaved pixels, already letterbox-sized, as the network's normalised planar BGR input. */
export function localizerInput(pixels: Uint8Array | Uint8ClampedArray, order: 'bgr' | 'rgba', box: Letterbox): Float32Array {
  const plane = LOCALIZER_SIZE * LOCALIZER_SIZE
  const stride = order === 'bgr' ? 3 : 4
  const out = new Float32Array(3 * plane)
  for (let ch = 0; ch < 3; ch++) {
    const mean = MEAN[ch]!, std = STD[ch]!
    const from = order === 'bgr' ? ch : 2 - ch
    out.fill((0 - mean) / std, ch * plane, (ch + 1) * plane)
    for (let y = 0; y < box.newH; y++) {
      for (let x = 0; x < box.newW; x++) {
        out[ch * plane + (y + box.padY) * LOCALIZER_SIZE + x + box.padX] = (pixels[(y * box.newW + x) * stride + from]! / 255 - mean) / std
      }
    }
  }
  return out
}

/** `localizerInput` of a whole BGR image. */
function matInput(cv: Cv, bgr: Cv, box: Letterbox): Float32Array {
  const small = new cv.Mat()
  try {
    cv.resize(bgr, small, new cv.Size(box.newW, box.newH), 0, 0, cv.INTER_AREA)
    return localizerInput(small.data as Uint8Array, 'bgr', box)
  } finally {
    small.delete()
  }
}

/** Logits back to a 0/1 mask over a `width` x `height` image; null when nothing is a card. */
export function maskFromLogits(cv: Cv, logits: Float32Array, box: Letterbox, width: number, height: number): Uint8Array | null {
  const { newW, newH, padX, padY } = box
  const crop = new cv.Mat(newH, newW, cv.CV_32F)
  const full = new cv.Mat()
  try {
    const p = crop.data32F as Float32Array
    for (let y = 0; y < newH; y++) {
      for (let x = 0; x < newW; x++) p[y * newW + x] = 1 / (1 + Math.exp(-logits[(y + padY) * LOCALIZER_SIZE + x + padX]!))
    }
    cv.resize(crop, full, new cv.Size(width, height), 0, 0, cv.INTER_LINEAR)
    const prob = full.data32F as Float32Array
    const mask = new Uint8Array(width * height)
    let any = false
    for (let i = 0; i < mask.length; i++) if (prob[i]! > 0.5) { mask[i] = 1; any = true }
    return any ? mask : null
  } finally {
    crop.delete(); full.delete()
  }
}

/** The localizer over any runtime that turns one input into logits (production: onnxruntime-web in a worker). */
export function networkLocalizer(cv: Cv, run: (input: Float32Array) => Promise<Float32Array>, close?: () => void): Localizer {
  return {
    background: true,
    logits: run,
    async mask(bgr: Cv) {
      const width = bgr.cols as number, height = bgr.rows as number
      const box = letterbox(width, height)
      return maskFromLogits(cv, await run(matInput(cv, bgr, box)), box, width, height)
    },
    delete() { close?.() },
  }
}

/** The same network in OpenCV.js's own dnn module: about five times slower, kept for browsers without workers and for parity runs. */
export function createLocalizer(cv: Cv, modelBytes: Uint8Array): Localizer {
  const path = `frozen-localizer-${Date.now()}-${Math.random().toString(36).slice(2)}.onnx`
  cv.FS_createDataFile('/', path, modelBytes, true, false, false)
  let net: Cv
  try {
    net = cv.readNetFromONNX(path)
  } finally {
    // Always unlink the 13 MB ONNX file from Emscripten MEMFS after loading into Net.
    try { cv.FS_unlink('/' + path) } catch { /* ignore if runtime lacks FS_unlink */ }
  }
  const forward = (input: Float32Array): Float32Array => {
    const plane = LOCALIZER_SIZE * LOCALIZER_SIZE
    const canvas = new cv.Mat(LOCALIZER_SIZE, LOCALIZER_SIZE, cv.CV_32FC3)
    let blob: Cv = null
    let out: Cv = null
    try {
      const c = canvas.data32F as Float32Array
      for (let i = 0; i < plane; i++) for (let ch = 0; ch < 3; ch++) c[i * 3 + ch] = input[ch * plane + i]!
      blob = cv.blobFromImage(canvas, 1, new cv.Size(LOCALIZER_SIZE, LOCALIZER_SIZE), new cv.Scalar(0, 0, 0, 0), false, false)
      net.setInput(blob)
      out = net.forward()
      return (out.data32F as Float32Array).slice()
    } finally {
      canvas.delete(); blob?.delete(); out?.delete()
    }
  }
  return {
    logits: async (input) => forward(input),
    mask(bgr: Cv): Uint8Array | null {
      const width = bgr.cols as number, height = bgr.rows as number
      const box = letterbox(width, height)
      return maskFromLogits(cv, forward(matInput(cv, bgr, box)), box, width, height)
    },
    delete() { net.delete() },
  }
}

/** The one card a mask shows, as ordered corners; null unless it is as clear as a sender's card must be. */
export function cardQuad(cv: Cv, mask: Uint8Array | null, width: number, height: number): Pt[] | null {
  const main = mask && mainRegion(cv, mask, width, height)
  if (!main) return null
  const quad = maskQuad(cv, main.region, width, height)
  return quad && isSenderCard(quad, main.area, width, height) ? quad : null
}

/** Mask component count (8-connectivity) for the safety gate. */
function components(cv: Cv, mask: Uint8Array, width: number, height: number): number {
  const m = new cv.Mat(height, width, cv.CV_8UC1)
  const labels = new cv.Mat()
  const stats = new cv.Mat()
  const centroids = new cv.Mat()
  try {
    ;(m.data as Uint8Array).set(mask)
    const count = cv.connectedComponentsWithStats(m, labels, stats, centroids, 8)
    return Math.max(0, count - 1)
  } finally {
    m.delete(); labels.delete(); stats.delete(); centroids.delete()
  }
}

/** Short side over the square root of the area of a 3:2 to 4:3 postcard: the inset needs no corners, so a card cut by the frame has one too. */
const SHORT_SIDE_OF_AREA = 0.84

/**
 * Foreground ROI of the frame mask, with keypoint centres kept `SENDER_INSET`
 * of the card's short side inside it, so the localizer's soft edge never lets
 * the table in. Null when the mask shows no card: the whole frame, table
 * included, must never be described instead.
 */
export function recipientFeatures(cv: Cv, frame: Cv, mask: Uint8Array | null): { features: Features; components: number } | null {
  if (!mask) return null
  const w = frame.cols
  const h = frame.rows
  let x0 = w, y0 = h, x1 = -1, y1 = -1, area = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x] !== 0) {
        area++
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < 0 || x1 + 1 - x0 < 2 || y1 + 1 - y0 < 2) return null
  const comps = components(cv, mask, w, h)
  const rw = x1 + 1 - x0
  const rh = y1 + 1 - y0
  const inset = Math.max(1, Math.ceil(SENDER_INSET * SHORT_SIDE_OF_AREA * Math.sqrt(area)))
  const region = new cv.Mat(h, w, cv.CV_8UC1)
  const kernel = cv.Mat.ones(2 * inset + 1, 2 * inset + 1, cv.CV_8U)
  let roi: Cv = null
  try {
    ;(region.data as Uint8Array).set(mask)
    // The frame's own edge is not the card's: beyond it the card goes on.
    cv.erode(region, region, kernel, new cv.Point(-1, -1), 1, cv.BORDER_CONSTANT, new cv.Scalar(255))
    const inner = region.data as Uint8Array
    const local = new Uint8Array(rw * rh)
    for (let y = 0; y < rh; y++) local.set(inner.subarray((y + y0) * w + x0, (y + y0) * w + x0 + rw), y * rw)
    roi = frame.roi(new cv.Rect(x0, y0, rw, rh))
    const f = gridFeatures(cv, roi, local, rw)
    return { features: { ...f, originX: x0, originY: y0, frameWidth: w, frameHeight: h }, components: comps }
  } finally {
    region.delete(); kernel.delete(); roi?.delete()
  }
}

// ---------------------------------------------------------------- retrieval

export interface Vocabulary {
  histogram(features: Features, query: boolean): Float32Array
  delete(): void
}

/** Frozen vocabulary: 1024x128 float32 centres then 1024 float32 IDF weights. */
export function createVocabulary(cv: Cv, blob: Float32Array): Vocabulary {
  const words = 1024
  if (blob.length !== words * 128 + words) throw new Error('vocabulary size')
  const centers = new cv.Mat(words, 128, cv.CV_32F)
  ;(centers.data32F as Float32Array).set(blob.subarray(0, words * 128))
  const idf = blob.slice(words * 128)
  return {
    histogram(features: Features, query: boolean): Float32Array {
      const counts = new Float64Array(words)
      const n = featureCount(features)
      if (n > 0) {
        const rootedMat = rooted(cv, features.descriptors, n)
        const matcher = new cv.BFMatcher(cv.NORM_L2, false)
        const pairs = new cv.DMatchVectorVector()
        try {
          matcher.knnMatch(rootedMat, centers, pairs, 2)
          for (let i = 0; i < pairs.size(); i++) {
            const pair = pairs.get(i)
            try {
              for (let k = 0; k < pair.size(); k++) {
                const m = pair.get(k)
                const squared = m.distance * m.distance
                counts[m.trainIdx] += query ? Math.exp(-squared / 0.05) : 1
              }
            } finally {
              pair.delete()
            }
          }
        } finally {
          pairs.delete(); matcher.delete(); rootedMat.delete()
        }
      }
      const out = new Float32Array(words)
      let norm = 0
      for (let i = 0; i < words; i++) { out[i] = Math.sqrt(counts[i]!) * idf[i]!; norm += out[i]! * out[i]! }
      norm = Math.max(Math.sqrt(norm), 1e-12)
      for (let i = 0; i < words; i++) out[i] = out[i]! / norm
      return out
    },
    delete() { centers.delete() },
  }
}

export interface Reference {
  readonly id: string
  readonly features: Features
  readonly histogram: Float32Array
}

export function reference(id: string, features: Features, vocabulary: Vocabulary): Reference {
  return { id, features, histogram: vocabulary.histogram(features, false) }
}

// ---------------------------------------------------------------- matching

function hull(points: Pt[]): Pt[] {
  const sorted = [...new Map(points.map((p) => [`${p.x},${p.y}`, p])).values()].sort((a, b) => a.x - b.x || a.y - b.y)
  if (sorted.length < 3) return sorted
  const lower: Pt[] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: Pt[] = []
  for (const p of [...sorted].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop()
    upper.push(p)
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}

function shoelace(points: Pt[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!
    sum += a.x * b.y - b.x * a.y
  }
  return sum / 2
}

function convex(points: Pt[]): boolean {
  let sign = 0
  for (let i = 0; i < points.length; i++) {
    const c = cross(points[i]!, points[(i + 1) % points.length]!, points[(i + 2) % points.length]!)
    const s = c > 0 ? 1 : c < 0 ? -1 : 0
    if (s !== 0) {
      if (sign !== 0 && s !== sign) return false
      sign = s
    }
  }
  return sign !== 0
}

function contains(polygon: Pt[], p: Pt): boolean {
  let sign = 0
  for (let i = 0; i < polygon.length; i++) {
    const c = cross(polygon[i]!, polygon[(i + 1) % polygon.length]!, p)
    const s = c > 0 ? 1 : c < 0 ? -1 : 0
    if (s !== 0) {
      if (sign !== 0 && s !== sign) return false
      sign = s
    }
  }
  return true
}

function segmentDistance(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function project(h: Float64Array, p: Pt): Pt {
  const w = h[6]! * p.x + h[7]! * p.y + h[8]!
  return { x: (h[0]! * p.x + h[1]! * p.y + h[2]!) / w, y: (h[3]! * p.x + h[4]! * p.y + h[5]!) / w }
}

const round4 = (v: number) => Math.round(v * 10_000) / 10_000

/** `vision.verify` + `engine.projected_bbox_outside`, plus the frame-centre distance. */
function verify(cv: Cv, query: Features, queryRooted: Cv | null, ref: Reference): Candidate {
  const empty = (): Candidate => ({ id: ref.id, finalScore: 0, inliers: 0, matches: 0, inlierRatio: 0, coverage: 0, geometryVerified: false, centreDistance: Infinity })
  const refCount = featureCount(ref.features)
  if (!queryRooted || Math.min(featureCount(query), refCount) < 4) return empty()
  const refRooted = rooted(cv, ref.features.descriptors, refCount)
  const matcher = new cv.BFMatcher(cv.NORM_L2, false)
  const pairs = new cv.DMatchVectorVector()
  const good: { q: number; t: number; d: number }[] = []
  try {
    matcher.knnMatch(refRooted, queryRooted, pairs, 2)
    for (let i = 0; i < pairs.size(); i++) {
      const pair = pairs.get(i)
      try {
        if (pair.size() === 2 && pair.get(0).distance < RATIO * pair.get(1).distance) {
          const m = pair.get(0)
          good.push({ q: m.queryIdx, t: m.trainIdx, d: m.distance })
        }
      } finally {
        pair.delete()
      }
    }
  } finally {
    pairs.delete(); matcher.delete(); refRooted.delete()
  }
  good.sort((a, b) => a.d - b.d)
  const used = new Set<string>()
  const unique = good.filter((m) => {
    const key = `${pyRound(query.xy[2 * m.t]!)},${pyRound(query.xy[2 * m.t + 1]!)}`
    if (used.has(key)) return false
    used.add(key)
    return true
  })
  if (unique.length < 6) return { ...empty(), matches: unique.length }
  const a = unique.map((m) => ({ x: ref.features.xy[2 * m.q]!, y: ref.features.xy[2 * m.q + 1]! }))
  const b = unique.map((m) => ({ x: query.xy[2 * m.t]!, y: query.xy[2 * m.t + 1]! }))
  const src = pointsMat(cv, a)
  const dst = pointsMat(cv, b)
  const inlierMask = new cv.Mat()
  let homography: Cv = null
  let h: Float64Array
  let kept: Pt[]
  try {
    cv.setRNGSeed(42)
    homography = cv.findHomography(src, dst, USAC_MAGSAC, 4, inlierMask, 3000, 0.999)
    if (homography.empty() || inlierMask.rows === 0) {
      return { ...empty(), matches: unique.length }
    }
    h = Float64Array.from(homography.data64F as Float64Array)
    const flags = inlierMask.data as Uint8Array
    kept = a.filter((_, i) => flags[i] !== 0)
  } finally {
    src.delete(); dst.delete(); homography?.delete(); inlierMask.delete()
  }
  const n = kept.length
  if (n < 4) return { ...empty(), matches: unique.length }
  const coverage = Math.abs(shoelace(hull(kept))) / (ref.features.width * ref.features.height)
  const left = Math.min(...kept.map((p) => p.x)), top = Math.min(...kept.map((p) => p.y))
  const right = Math.max(...kept.map((p) => p.x)), bottom = Math.max(...kept.map((p) => p.y))
  const poly = [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }].map((p) => project(h, p))
  if (poly.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y)) || !convex(poly)) return { ...empty(), matches: unique.length }
  const area = shoelace(poly)
  const lengths = poly.map((p, i) => dist(p, poly[(i + 3) % 4]!))
  if (area < 300 || Math.max(...lengths) / Math.max(Math.min(...lengths), 1) > 8) return { ...empty(), matches: unique.length }
  const ratio = n / unique.length
  const score = n * Math.min(1, coverage / 0.2) * Math.min(1, ratio / 0.5)
  const outside = poly.some((p) => p.x < -0.25 * query.width || p.x > 1.25 * query.width || p.y < -0.25 * query.height || p.y > 1.25 * query.height)
  const card = [{ x: 0, y: 0 }, { x: ref.features.width, y: 0 }, { x: ref.features.width, y: ref.features.height }, { x: 0, y: ref.features.height }]
    .map((p) => project(h, p)).map((p) => ({ x: p.x + query.originX, y: p.y + query.originY }))
  const centre = { x: query.frameWidth / 2, y: query.frameHeight / 2 }
  const cardValid = card.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) && convex(card)
  const centreDistance = !cardValid ? Infinity : contains(card, centre) ? 0
    : Math.min(...card.map((p, i) => segmentDistance(centre, p, card[(i + 1) % 4]!))) / Math.hypot(query.frameWidth, query.frameHeight)
  return {
    id: ref.id,
    finalScore: outside ? 0 : score,
    inliers: n,
    matches: unique.length,
    inlierRatio: round4(ratio),
    coverage: round4(coverage),
    geometryVerified: true,
    centreDistance,
  }
}

/** Frozen strict_combined gate on one candidate. */
export function strictCombined(c: Candidate, components: number, minInlierRatio = MIN_INLIER_RATIO): boolean {
  if (!c.geometryVerified || c.finalScore < MIN_SCORE || c.inlierRatio < minInlierRatio || c.coverage < MIN_COVERAGE) return false
  if (components > MAX_COMPONENTS && !(c.coverage >= MULTI_MIN_COVERAGE && c.inlierRatio >= MULTI_MIN_INLIER_RATIO)) return false
  return true
}

export function match(
  cv: Cv,
  query: Features,
  references: readonly Reference[],
  vocabulary: Vocabulary,
  components: number,
  requireCentred = false,
  allowDecisive = true,
): Decision {
  if (references.length === 0) throw new Error('no references')
  const qh = vocabulary.histogram(query, true)
  const scores = references.map((r) => r.histogram.reduce((s, v, i) => s + v * qh[i]!, 0))
  const shortlist = references.map((_, i) => i).sort((x, y) => scores[y]! - scores[x]! || x - y).slice(0, Math.min(TOP_K, references.length))
  const n = featureCount(query)
  const queryRooted = n >= 4 ? rooted(cv, query.descriptors, n) : null
  let results: Candidate[]
  try {
    results = shortlist.map((i) => verify(cv, query, queryRooted, references[i]!))
  } finally {
    queryRooted?.delete()
  }
  const ranked = results.map((c, i) => ({ c, i })).sort((x, y) => y.c.finalScore - x.c.finalScore || x.i - y.i).map((x) => x.c)
  const best = ranked[0]!
  const runner = ranked.find((c) => c.id !== best.id)?.finalScore ?? 0
  const separation = best.finalScore / Math.max(runner, 1)
  const baseline = best.finalScore >= THRESHOLD && separation >= MARGIN && best.inliers >= 12 && best.coverage >= 0.04 && best.inlierRatio >= 0.3
  const centred = (c: Candidate) => !requireCentred || c.centreDistance <= MAX_CENTRE_DISTANCE
  // Decisive winner whose only shortfall is the inlier ratio (dark cards with
  // a repeated pattern); every other strict constraint still applies. Same
  // rule as the Android port: +16 correct, 0 wrong, 0 false accepts.
  const decisive = allowDecisive && best.finalScore >= DECISIVE_MIN_SCORE && separation >= DECISIVE_MIN_SEPARATION
  const strict = strictCombined(best, components) || (decisive && strictCombined(best, components, DECISIVE_MIN_INLIER_RATIO))
  const accepted = baseline && strict && centred(best)
  const strong = (c: Candidate) => c.finalScore >= THRESHOLD && c.inliers >= 12 && c.coverage >= 0.04 && c.inlierRatio >= 0.3 &&
    strictCombined(c, components) && centred(c)
  const strongIds = [...new Set(ranked.filter(strong).map((c) => c.id))]
  const ambiguousIds = strong(best) && strongIds.length >= 2 ? strongIds : []
  const opens = accepted && ambiguousIds.length === 0
  return { baselineAccepted: baseline, accepted: opens, id: opens ? best.id : null, best, ambiguousIds }
}

/**
 * True when two sender photos show the same postcard (one postcard per
 * recipient). There is no runner-up to separate from, so the decisive-winner
 * relaxation never applies: the full strict_combined inlier ratio is required.
 */
export function sameCard(cv: Cv, candidate: Features, earlier: Features, vocabulary: Vocabulary): boolean {
  if (featureCount(candidate) < 4 || featureCount(earlier) < 4) return false
  return match(cv, candidate, [reference('earlier', earlier, vocabulary)], vocabulary, 1, false, false).accepted
}
