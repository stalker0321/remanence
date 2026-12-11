// Kept apart from sealCapsule so send-flow code can classify refusals
// without loading the sealing/crypto stack.
export type SealCapsuleErrorCode =
  | 'phase'
  | 'owner'
  | 'bundle'
  | 'stale'
  | 'recipient'
  | 'photo'
  | 'expression'
  | 'recognition'
  | 'content'
  | 'statement'
  | 'sign'
  | 'envelope'
  | 'contract'
  | 'voice'
  | 'video'

/** Typed, secret-free operational refusal. `message` is always the code. */
export class SealCapsuleError extends Error {
  constructor(readonly code: SealCapsuleErrorCode) {
    super(code)
    this.name = 'SealCapsuleError'
  }
}
