import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { HistoryRow, postmarkOf } from '../src/history/HistoryPage'
import { historyKey, type HistoryItem } from '../src/history/api'
import type { MessageKey } from '../src/i18n/catalog'
import { translate } from '../src/i18n/translate'
import { ProtocolError } from '../src/protocol/errors'
import { ScanError } from '../src/scan/errors'
import { explainScan } from '../src/scan/notice'
import { chooserDate, PostcardStack, ScanFailurePanel, scanFailure, type ScanChoice, type ScanFailure } from '../src/scan/ScanPanels'
import { SyncError } from '../src/sync/errors'

const t = (key: MessageKey) => translate('en', key)
const made = 1_760_961_600n // 20 October 2025, 12:00 UTC

describe('why a postcard did not open', () => {
  it('blames the version only for a format this build does not know', () => {
    expect(scanFailure(explainScan(new ProtocolError('UNKNOWN_VERSION')))).toBe('unsupported')
    expect(scanFailure(explainScan(new ScanError('MEDIA_UNREACHED')))).toBe('media')
    expect(scanFailure(explainScan(new ScanError('EMPTY')))).toBe('empty')
    for (const error of [new SyncError('UNREACHED'), new SyncError('HASH_MISMATCH'), new ProtocolError('INVALID_ENCODING'), new TypeError('offline')]) {
      expect(scanFailure(explainScan(error))).toBeNull()
    }
  })
  it('offers a refresh for a newer version, only a retry for a lost connection', () => {
    const panel = (failure: ScanFailure) => renderToStaticMarkup(createElement(ScanFailurePanel, { failure, t, onRetry: vi.fn(), onClose: vi.fn(), onRefresh: vi.fn() }))
    expect(panel('unsupported')).toContain(`>${t('historyRefresh')}</button>`)
    for (const failure of ['media', 'empty'] as const) {
      expect(panel(failure)).not.toContain(`>${t('historyRefresh')}</button>`)
      expect(panel(failure)).toContain(`>${t('historyRetry')}</button>`)
    }
    expect(panel('media')).not.toContain(t('openUnsupported'))
  })
})

describe('choosing between postcards that look the same', () => {
  const choice = (patch: Partial<ScanChoice>): ScanChoice => ({ capsuleId: 'a', handle: 'anna', own: false, createdAt: made, place: null, ...patch })
  it('writes the whole date and gives up on impossible ones', () => {
    expect(chooserDate(made, 'en', 'UTC')).toBe('October 20, 2025')
    for (const seconds of [null, 0n, -1n, 2n ** 63n - 1n]) expect(chooserDate(seconds, 'en')).toBeNull()
  })
  it('names the sender, the day and the place, and the reader\'s own postcard', () => {
    const html = renderToStaticMarkup(createElement(PostcardStack, { t, language: 'en', onChoose: vi.fn(), choices: [
      choice({ place: 'Lviv' }), choice({ capsuleId: 'b', own: true }), choice({ capsuleId: 'c', handle: null, createdAt: null }),
    ] }))
    expect(html.match(/<button/g)).toHaveLength(3)
    for (const words of ['@anna', 'October 20, 2025', 'Lviv', t('chooserOwn'), `${t('senderUnknown')} 3`, t('chooserUnknownDate')]) expect(html).toContain(words)
  })
})

describe('history marks', () => {
  const row = (patch: Partial<HistoryItem>): HistoryItem => ({
    capsule_id: 'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee', protocol_version: 1, delivery_id: null, status: 'READY',
    created_at: '2026-10-18T12:00:00+00:00', published_at: null, expires_at: null, first_opened_at: null, revoked_at: null,
    recipient: { user_id: null, handle: 'target_qa', hint: null, is_self: false },
    locator: { status: 'NONE', code: null }, cancel_action: null, cancel_deadline: null, ...patch,
  } as HistoryItem)
  const html = (item: HistoryItem, returnsStamp = false) => renderToStaticMarkup(createElement(HistoryRow, {
    key: historyKey(item), row: item, t, language: 'en', disabled: false, alive: () => true, returnsStamp, onCancel: vi.fn(),
  }))
  it('stamps only an opened postcard with its day', () => {
    const opened = html(row({ status: 'OPENED', first_opened_at: '2026-10-20T12:00:00+00:00' }))
    expect(opened).toContain('postmark--inked')
    expect(opened).toMatch(/<text[^>]*>20<\/text><text[^>]*>oct<\/text>/)
    expect(html(row({}))).not.toContain('<text')
  })
  it('steps back what is over and marks nothing on drafts', () => {
    for (const status of ['REVOKED', 'CANCELLED', 'EXPIRED', 'ABORTED'] as const) expect(html(row({ status }))).toContain('data-over="true"')
    expect(html(row({}))).not.toContain('data-over')
    expect(postmarkOf('DRAFT')).toBeNull()
    expect(postmarkOf('UNSUPPORTED')).toBeNull()
  })
  it('promises a stamp back only when one is behind the postcard', () => {
    const cancellable = row({ cancel_action: 'REVOKE_V1' })
    expect(html(cancellable, true)).toContain(t('historyStampReturns'))
    expect(html(cancellable)).not.toContain(t('historyStampReturns'))
  })
})
