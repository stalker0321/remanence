// Kept apart from the producer so shell code can match refusals without
// loading the OpenCV/SIFT stack.
export type FrontStillErrorCode =
  | 'dimensions'
  | 'pixels'
  | 'stale'
  | 'cancelled'
  | 'decode'
  | 'crop'
  | 'warp'
  | 'features'
  | 'unavailable'
  | 'internal'

/** Bounded, redacted producer refusal. Never pixel/JPEG/descriptor data. */
export class FrontStillError extends Error {
  constructor(readonly code: FrontStillErrorCode) {
    super(code)
    this.name = 'FrontStillError'
  }
}
