import type { MessageKey } from '../i18n/catalog'
import { CollageError } from '../collage/errors'
import { SyncError } from '../sync/errors'
import { PendingIncomingError } from '../sync/pendingIncomingError'
import { ScanError } from './errors'
import { ProtocolError } from '../protocol/errors'
import { RecognitionIndexError, RecognitionEngineError } from './recognitionErrors'

export function explainScan(error: unknown): MessageKey {
  if (error instanceof PendingIncomingError) return 'scanLoadIncomplete'
  if (error instanceof RecognitionEngineError) {
    switch (error.code) {
      case 'cancelled':
      case 'stale':
        return 'scanCancelled'
      case 'unavailable':
      case 'internal':
        return 'recognitionUnavailable'
      case 'invalid':
      case 'contract':
        return 'integrityFailed'
      case 'decode':
      case 'crop':
      case 'warp':
      case 'features':
      case 'dimensions':
      case 'pixels':
        return 'scanRetake'
      case 'incomplete':
        return 'incompleteIndex'
      default:
        return 'recognitionUnavailable'
    }
  }
  if (error instanceof RecognitionIndexError) {
    if (error.code === 'unavailable') return 'recognitionUnavailable'
    if (error.code === 'stale') return 'scanCancelled'
    return 'integrityFailed'
  }
  if (error instanceof ScanError) {
    switch (error.code) {
      case 'ADMISSION_AUTH_REQUIRED':
        return 'openSignIn'
      case 'ADMISSION_DENIED':
        return 'openDenied'
      case 'ADMISSION_UNAVAILABLE':
        return 'openUnconfirmed'
      case 'EMPTY':
        return 'emptyIndex'
      case 'NO_MATCH':
        return 'noMatch'
      case 'AMBIGUOUS':
        return 'ambiguousMatch'
      case 'MEDIA_UNREACHED':
        return 'mediaFailedTitle'
      case 'BODY_MISSING':
        return 'bodyMissing'
      case 'RECOGNITION_UNAVAILABLE':
        return 'recognitionUnavailable'
      case 'GRANT_MISMATCH':
        return 'keysLocked'
      case 'CANCELLED':
      case 'STALE':
        return 'scanCancelled'
      default:
        return 'cameraUnavailable'
    }
  }
  if (error instanceof CollageError) {
    if (error.code === 'STALE') return 'scanCancelled'
    if (error.code === 'GRANT') return 'keysLocked'
    if (error.code === 'UNSUPPORTED') return 'openUnsupported'
    return 'integrityFailed'
  }
  // Only a format this build does not know: a lost connection never lands here.
  if (error instanceof ProtocolError && error.code === 'UNKNOWN_VERSION') return 'openUnsupported'
  if (error instanceof SyncError) {
    if (error.code === 'HASH_MISMATCH') return 'integrityFailed'
    if (error.code === 'STALE' || error.code === 'CANCELLED') return 'scanCancelled'
    if (error.code === 'INCOMPLETE') return 'incompleteIndex'
    if (error.code === 'UNREACHED') return 'scanLoadIncomplete'
    return 'syncRejected'
  }
  return 'syncRejected'
}
