// Refusal types live apart from the engine and index so UI code can classify
// them without loading the matcher/OpenCV stack.
export type RecognitionIndexErrorCode = 'unavailable' | 'invalid' | 'stale'

/** Bounded, redacted refusal. Never carries ids/keys/plaintext/hints. */
export class RecognitionIndexError extends Error {
  constructor(readonly code: RecognitionIndexErrorCode) {
    super(code)
    this.name = 'RecognitionIndexError'
  }
}

export type RecognitionEngineErrorCode =
  | 'unavailable'
  | 'invalid'
  | 'incomplete'
  | 'cancelled'
  | 'stale'
  | 'contract'
  | 'internal'
  | 'dimensions'
  | 'pixels'
  | 'decode'
  | 'crop'
  | 'warp'
  | 'features'

/** Redacted bounded engine refusal; never carries feature data. */
export class RecognitionEngineError extends Error {
  constructor(readonly code: RecognitionEngineErrorCode) {
    super(code)
    this.name = 'RecognitionEngineError'
  }
}
