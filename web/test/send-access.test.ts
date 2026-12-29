import { describe, expect, it } from 'vitest'
import { sendAccessUnavailable } from '../src/access/problems'
import { sendFeedback } from '../src/create/sendFeedback'

const code = 'SEND_ACCESS_UNAVAILABLE'
const v1 = {
  type: 'https://remanence.invalid/problems/send-access', title: 'Sending access', status: 503, code,
  detail: 'PRIVATE_DETAIL_NOT_RENDERED', request_id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', retryable: true,
}
const pending = { type: 'about:blank', title: code, status: 503, code }

describe('sending is temporarily unavailable', () => {
  it('recognizes both bounded problem shapes', () => {
    expect(sendAccessUnavailable(503, v1)).toBe(true)
    expect(sendAccessUnavailable(503, pending)).toBe(true)
  })
  it.each([
    { status: 500 }, { code: 'UNKNOWN' }, { retryable: false }, { request_id: 'bad' },
    { title: '' }, { detail: 'x'.repeat(1025) }, { secret: 'PRIVATE' },
  ])('does not trust a malformed answer %j', (patch) => {
    expect(sendAccessUnavailable(503, { ...v1, ...patch })).toBe(false)
  })
  it('rejects code-only, wrong HTTP, malformed pending and arbitrary exceptions', () => {
    for (const value of [null, { code }, new Error(code), { ...pending, type: 'other' }, { ...pending, title: 'other' }]) {
      expect(sendAccessUnavailable(503, value)).toBe(false)
    }
    expect(sendAccessUnavailable(409, v1)).toBe(false)
  })
  it('reads as "not sent yet", never as a limit', () => {
    expect(sendFeedback({ kind: 'access-unavailable' })).toEqual({ notice: 'sendInterrupted', help: 'sendAccessUnavailableHelp' })
  })
})
