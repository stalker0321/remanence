import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { shouldClearHeldGiftCode } from '../src/gift/heldCode'
import { GiftUnavailable } from '../src/gift/GiftUnavailable'
import { fetchPendingIncoming, PendingIncomingError } from '../src/sync/pendingIncoming'
import { explainScan } from '../src/scan/notice'
import { VoiceRecorder } from '../src/create/voice'
import { recordingBlocksStep } from '../src/create/stepGuard'
import { sendExit, sendFeedback } from '../src/create/sendFeedback'
import { resetCreateDraft } from '../src/create/finishDraft'
import { NoteDraft } from '../src/create/note'
import { PhotoDraft } from '../src/create/photos'
import { MusicDraft } from '../src/create/music'
import { RecipientDraft } from '../src/create/recipient'
import { catalog } from '../src/i18n/catalog'
import { translate } from '../src/i18n/translate'
import type { ApiResult, ApiTransport } from '../src/auth/http'
import type { ServicePin } from '../src/gift/claim'

const A = '11111111-2222-4333-8444-555555555555'
const B = '66666666-7777-4888-8999-aaaaaaaaaaaa'

describe('W1: existing-account login keeps the gift code', () => {
  it('keeps the code when signed-out becomes an existing account', () => {
    expect(shouldClearHeldGiftCode({ phase: 'signed-out', accountId: null }, { phase: 'keys-unlocked', accountId: A })).toBe(false)
    expect(shouldClearHeldGiftCode({ phase: 'authenticated', accountId: A }, { phase: 'keys-unlocked', accountId: A })).toBe(false)
  })
  it('clears on sign-out and on switching to another account', () => {
    expect(shouldClearHeldGiftCode({ phase: 'keys-unlocked', accountId: A }, { phase: 'signed-out', accountId: null })).toBe(true)
    expect(shouldClearHeldGiftCode({ phase: 'keys-unlocked', accountId: A }, { phase: 'keys-unlocked', accountId: B })).toBe(true)
  })
})

describe('W2: a server error is not "nothing arrived"', () => {
  const pin = {} as ServicePin
  const account = { accountId: A, bundleId: B }
  const transport = (reply: () => Promise<ApiResult>): ApiTransport => ({ request: reply })
  const run = (reply: () => Promise<ApiResult>) => fetchPendingIncoming(transport(reply), () => 't', account, pin)

  it('treats 404 and an empty 200 as an empty list', async () => {
    await expect(run(async () => ({ status: 404, body: null }))).resolves.toEqual([])
    await expect(run(async () => ({ status: 200, body: { items: [] } }))).resolves.toEqual([])
    await expect(run(async () => ({ status: 200, body: {} }))).resolves.toEqual([])
  })
  it('rejects 5xx, other non-200 and network failures', async () => {
    for (const status of [500, 502, 503, 401, 429]) {
      await expect(run(async () => ({ status, body: null }))).rejects.toBeInstanceOf(PendingIncomingError)
    }
    await expect(run(async () => { throw new TypeError('offline') })).rejects.toBeInstanceOf(PendingIncomingError)
    await expect(run(async () => ({ status: 200, body: { items: 'bad' } }))).rejects.toBeInstanceOf(PendingIncomingError)
  })
  it('shows the calm retry notice, not the empty-index one', () => {
    expect(explainScan(new PendingIncomingError(503))).toBe('scanLoadIncomplete')
    expect(translate('ru', 'scanLoadIncomplete')).toBe('не всё загрузилось · попробовать снова')
    expect(translate('en', 'scanLoadIncomplete')).toBe('couldn’t load everything · try again')
    expect(translate('ru', 'scanLoadIncomplete')).not.toBe(translate('ru', 'emptyIndex'))
  })
})

describe('W3: /c without config is never blank', () => {
  it.each(['ru', 'en'] as const)('renders the heading and the retry in %s', (language) => {
    const html = renderToStaticMarkup(createElement(GiftUnavailable, { t: (key) => translate(language, key), onRetry: () => undefined }))
    expect(html).toContain(catalog[language].giftPageTitle)
    expect(html).toContain(catalog[language].giftOfflineRetry)
    expect(html).toContain('<h1>')
    expect(html).toContain('<button')
  })
  it('has the specified copy', () => {
    expect(translate('ru', 'giftPageTitle')).toBe('открытка с кодом')
    expect(translate('ru', 'giftOfflineRetry')).toBe('нужен интернет · попробовать снова')
    expect(translate('en', 'giftPageTitle')).toBe('postcard with a code')
    expect(translate('en', 'giftOfflineRetry')).toBe('internet needed · try again')
  })
})

describe('W4: recording and the step', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('blocks moving to another step while recording, not staying', () => {
    expect(recordingBlocksStep(true, 'content', 'composition')).toBe(true)
    expect(recordingBlocksStep(true, 'content', 'postcard')).toBe(true)
    expect(recordingBlocksStep(true, 'content', 'content')).toBe(false)
    expect(recordingBlocksStep(false, 'content', 'composition')).toBe(false)
  })

  it('stops the microphone when the permission prompt resolves after cancel', async () => {
    const stopped = vi.fn()
    const tracks = [{ stop: stopped }, { stop: stopped }]
    let grant: (stream: unknown) => void = () => undefined
    const recorderCtor = vi.fn()
    class FakeRecorder { static isTypeSupported = () => true; constructor() { recorderCtor() } }
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise((resolve) => { grant = resolve }) } })
    const recorder = new VoiceRecorder()
    const started = recorder.start(() => undefined)
    recorder.cancel() // the step unmounted while the prompt was open
    grant({ getTracks: () => tracks })
    await expect(started).rejects.toMatchObject({ code: 'failed' })
    expect(stopped).toHaveBeenCalledTimes(2)
    expect(recorderCtor).not.toHaveBeenCalled()
  })
})

describe('W6: unknown send result and Done', () => {
  it('routes an unconfirmed result to History, others to Home', () => {
    const unknown = sendFeedback({ kind: 'unknown', stage: 'publish', code: 'unknown' })
    expect(unknown?.help).toBe('sendUncertainHelp')
    expect(sendExit(unknown)).toEqual({ target: 'history', label: 'sendCheckDelivery' })
    expect(sendExit(sendFeedback({ kind: 'access-denied' } as never))).toEqual({ target: 'home', label: 'sendExit' })
    expect(sendExit(null).target).toBe('home')
    expect(translate('ru', 'sendCheckDelivery')).toBe('проверить отправку')
    expect(translate('en', 'sendCheckDelivery')).toBe('check delivery')
    expect(translate('ru', 'sendDone')).toBe('готово')
    expect(translate('en', 'sendDone')).toBe('done')
  })

  it('Done empties the draft so a second postcard starts clean', () => {
    const note = new NoteDraft()
    const photos = new PhotoDraft()
    const music = new MusicDraft()
    const recipient = new RecipientDraft()
    note.edit('hello')
    const wipePhotos = vi.spyOn(photos, 'wipe')
    const wipeMusic = vi.spyOn(music, 'wipe')
    const restart = vi.spyOn(recipient, 'restart')
    resetCreateDraft({ recipient, note, photos, music })
    expect(note.text()).toBe('')
    expect(photos.photos()).toEqual([])
    expect(wipePhotos).toHaveBeenCalledTimes(1)
    expect(wipeMusic).toHaveBeenCalledTimes(1)
    expect(restart).toHaveBeenCalledTimes(1)
    expect(recipient.confirmed()).toBeNull()
  })
})
