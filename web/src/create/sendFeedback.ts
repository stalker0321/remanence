import type { MessageKey } from '../i18n/catalog'
import type { SendOutcome } from './sendAttempt'

/** Nobody refused the postcard: the request was lost, the server was down or
 * busy, or the send code itself did not load. */
const PASSING = new Set(['transport', 'cancelled', 'unknown', 'http', 'INTERNAL_ERROR', 'INTERNAL_UNAVAILABLE', 'RATE_LIMITED'])

/** Whether the same postcard may be sent again in place. */
export function sendRetryable(outcome: SendOutcome | null): boolean {
  if (outcome === null) return false
  if (outcome.kind === 'access-unavailable') return true
  if (outcome.kind === 'unknown') return PASSING.has(outcome.code)
  if (outcome.kind !== 'refused') return false
  return outcome.stage === 'preflight' ? outcome.code === 'expression' : PASSING.has(outcome.code)
}

/** Presentation only. Never infer rollback from a received draft error, and
 * never display a transport/server code or change the attempt's lifecycle. */
export function sendFeedback(outcome: SendOutcome | null): {
  notice: MessageKey
  help: MessageKey | null
} | null {
  if (outcome === null || outcome.kind === 'stale') return null
  if (outcome.kind === 'sent') return { notice: 'sendSent', help: null }
  if (outcome.kind === 'access-denied') return { notice: 'sendLimitReached', help: 'sendLimitHelp' }
  if (outcome.kind === 'access-unavailable') return { notice: 'sendAccessUnavailable', help: 'sendAccessUnavailableHelp' }
  if (sendRetryable(outcome)) {
    // Before finalize the server holds at most a draft, so "not sent yet" is certain.
    const local = outcome.kind === 'refused' && outcome.stage !== 'draft'
    const before = outcome.stage === 'draft' || outcome.stage === 'upload'
    return { notice: local ? 'sendNotSent' : before ? 'sendInterrupted' : 'sendNotConfirmed', help: 'sendRetryHelp' }
  }
  if (outcome.kind === 'unknown') return { notice: 'sendNotConfirmed', help: 'sendUncertainHelp' }
  return outcome.stage === 'draft'
    ? { notice: 'sendDraftFailed', help: 'sendUncertainHelp' }
    : { notice: 'sendNotSent', help: 'sendLocalHelp' }
}

/**
 * Where the exit button after a failed or unconfirmed send goes. When the copy
 * says "check history first", the button must take the person to History, not
 * to Home, so they do not resend a postcard that may already be on its way.
 */
export function sendExit(feedback: { notice?: MessageKey; help: MessageKey | null } | null): { target: 'history' | 'home'; label: MessageKey } {
  return feedback?.help === 'sendUncertainHelp' || feedback?.notice === 'sendNotConfirmed'
    ? { target: 'history', label: 'sendCheckDelivery' }
    : { target: 'home', label: 'sendExit' }
}
