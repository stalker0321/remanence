import type { SendAccessFailure } from '../access/problems'

// Kept apart from publishCapsule so send-flow code can classify refusals
// without loading the publisher.
export type PublishStage = 'preflight' | 'draft' | 'upload' | 'finalize'

/** Bounded, redacted publisher failure. Never carries a response body or token. */
export class PublishCapsuleError extends Error {
  constructor(
    readonly stage: PublishStage,
    readonly category: string,
    readonly status?: number,
    readonly code?: string,
    readonly accessFailure?: SendAccessFailure,
  ) {
    super(code ?? category)
    this.name = 'PublishCapsuleError'
  }
}
