import { Fragment, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ClipboardEvent, type KeyboardEvent } from 'react'
import type { ApiTransport } from '../auth/http'
import type { MemoryKeys } from '../auth/memoryKeys'
import type { MessageKey } from '../i18n/catalog'
import { href } from '../router/route'
import type { SessionStore } from '../session/session'
import { Icon } from '../ui/Primitives'
import { lostRequest, unreachedStatus } from '../auth/reach'
import { claimCardGift, type ClaimHold, type GiftDto, type ServicePin } from './claim'
import { parseCode, type ParsedCode } from './cardSeal'
import { ClaimPaper } from './ClaimPaper'
import {
  GROUPS, accentParts, backspaceGroup, displayPhone, editGroup, formatCode, isCodeComplete, joinedCode, normalizeCodeInput, pasteIntoGroup,
  phoneMatchesCode, resendWait, splitGroups, stageOf, stepNumber, type ClaimStep, type CodeEdit,
} from './claimFlow'
import { clearHeldGiftCode, heldGift } from './heldCode'
import { DIAL_CODES, defaultCountry, toE164 } from './phone'

export { clearHeldGiftCode }

/** After this long the opening says, calmly, that the connection is slow. */
const SLOW_AFTER_MS = 2300

/** ADR-020: one enters the code from the postcard, signs in, then proves the number. */
export function GiftPage({ t, store, keys, transport, pin, language, linkedCode }: {
  t: (key: MessageKey) => string
  store: SessionStore
  keys: MemoryKeys
  transport: ApiTransport
  pin: ServicePin
  language: string
  /** The code from a /c/<code> address, as it came. */
  linkedCode?: string | undefined
}) {
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const [linked] = useState(() => normalizeCodeInput(linkedCode ?? ''))
  // A code in the address (/c/<code>) is newer than one held from before.
  const held = linked === '' ? heldGift.code : null
  const initialCode = held !== null && (held.ownerAccountId === null || held.ownerAccountId === view.accountId)
    ? held.parsed
    : null
  const [groups, setGroups] = useState<string[]>(() => splitGroups(initialCode ? initialCode.secret + initialCode.hintDigits : linked))
  const [code, setCode] = useState<ParsedCode | null>(initialCode)
  const [step, setStep] = useState<ClaimStep>(initialCode ? 'phone' : 'code')
  const [phone, setPhone] = useState('')
  const [country, setCountry] = useState(() => defaultCountry(navigator.language))
  const [sms, setSms] = useState('')
  const [proofId, setProofId] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [sentAt, setSentAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [gifts, setGifts] = useState<GiftDto[]>([])
  const [invalid, setInvalid] = useState<MessageKey | null>(null)
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const hold = useRef<ClaimHold>({ claim: null })
  /** `busy` reaches the buttons a render later; this stops a second tap at once. */
  const inFlight = useRef(false)
  const prevAccountRef = useRef<string | null>(view.accountId)
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const pendingFocus = useRef<number | null>(null)
  const ids = useId()
  useEffect(() => () => abort.current?.abort(), [])
  // The code is on the page now; the address and the history keep only /c.
  useEffect(() => {
    if (linkedCode !== undefined) window.history.replaceState(window.history.state, '', href('gift'))
  }, [])
  useEffect(() => {
    const prev = prevAccountRef.current
    prevAccountRef.current = view.accountId
    // Clear any held code when signing out from an account or switching accounts.
    if (prev !== null && prev !== view.accountId) {
      heldGift.code = null
      hold.current = { claim: null }
      setCode(null)
      setGroups(splitGroups(''))
      setPhone('')
      setSms('')
      setProofId(null)
      setSentAt(null)
      setGifts([])
      setStep('code')
    } else if (heldGift.code !== null && heldGift.code.ownerAccountId === null && view.accountId !== null) {
      // Bind pre-sign-in code to the newly signed-in account so another user cannot inherit it.
      heldGift.code = { parsed: heldGift.code.parsed, ownerAccountId: view.accountId }
    }
  }, [view.accountId])
  // The resend countdown reads the clock; the tick only repaints it.
  useEffect(() => {
    if (step !== 'sms' || sentAt === null) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [step, sentAt])
  useEffect(() => {
    if (step !== 'opening') { setSlow(false); return }
    const timer = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [step])
  useEffect(() => {
    const target = pendingFocus.current
    pendingFocus.current = null
    if (target === null) return
    const box = boxes.current[target]
    if (!box) return
    box.focus()
    box.setSelectionRange(box.value.length, box.value.length)
  }, [groups])
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([language], { type: 'region' })
    return Object.keys(DIAL_CODES).map((id) => ({ id, name: names.of(id) ?? id })).sort((a, b) => a.name.localeCompare(b.name, language))
  }, [language])
  const unlocked = view.phase === 'keys-unlocked'

  const token = (): string | null => store.secretsFor(store.getSnapshot().generation)?.accessToken ?? null

  function applyEdit(edit: CodeEdit) {
    pendingFocus.current = edit.focus
    setGroups(edit.groups)
    setInvalid(null)
  }

  function takeCode() {
    const parsed = parseCode(joinedCode(groups))
    if (!parsed) { setInvalid('giftCodeInvalid'); return }
    heldGift.code = { parsed, ownerAccountId: view.accountId }
    setCode(parsed)
    setInvalid(null)
    return parsed
  }

  async function once(work: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    try { await work() } finally { inFlight.current = false }
  }

  async function open(secret: string, found: GiftDto[]) {
    setStep('opening')
    const controller = new AbortController()
    abort.current = controller
    try {
      const outcome = await claimCardGift({ session: store, keys, transport, pin, secret, gifts: found, signal: controller.signal, held: hold.current })
      if (outcome === 'claimed') { heldGift.code = null; setStep('done') }
      else if (outcome === 'wrong-code') setStep('wrong-code')
      else { heldGift.code = null; setStep('failed') }
    } catch (error) {
      if (controller.signal.aborted) return
      // Lost on the way: the code, the proven number and the found gifts all stay for one more tap.
      if (lostRequest(error)) setStep('unreached')
      else { heldGift.code = null; setStep('failed') }
    }
  }

  async function askSms() {
    if (!code) return
    const number = toE164(phone, country)
    if (!number) { setInvalid('giftPhoneInvalid'); return }
    // The code's last two symbols end the number it was sent to: no text for a number that cannot fit.
    if (!phoneMatchesCode(number, code.hintDigits)) { setInvalid('giftPhoneMismatch'); return }
    const bearer = token()
    if (!bearer) return
    setBusy(true)
    setInvalid(null)
    try {
      const started = await transport.request({
        path: '/v2/phone-proofs', method: 'POST', token: bearer, body: { phone: number, sms_text_version: 'v1' },
      })
      if (started.status === 200) {
        setProofId((started.body as { proof_id: string }).proof_id)
        setSentTo(displayPhone(number, DIAL_CODES[country]))
        setSentAt(Date.now())
        setNow(Date.now())
        setSms('')
        setStep('sms')
      } else setInvalid(started.status === 429 ? 'giftRateLimited' : unreachedStatus(started.status) ? 'giftNetwork' : 'giftPhoneInvalid')
    } catch { setInvalid('giftNetwork') } finally { setBusy(false) }
  }

  async function checkSms() {
    const bearer = token()
    if (!bearer || !proofId || !code) return
    setBusy(true)
    setInvalid(null)
    try {
      const checked = await transport.request({
        path: `/v2/phone-proofs/${proofId}/check`, method: 'POST', token: bearer, body: { code: sms.trim() },
      })
      if (checked.status === 200) {
        const found = (checked.body as { gifts: GiftDto[] }).gifts
        setGifts(found)
        if (found.length === 0) setStep('none')
        else await open(code.secret, found)
      } else setInvalid(checked.status === 429 ? 'giftRateLimited' : unreachedStatus(checked.status) ? 'giftNetwork' : 'giftSmsWrong')
    } catch { setInvalid('giftNetwork') } finally { setBusy(false) }
  }

  function toPhone() {
    setInvalid(null)
    setStep('phone')
  }

  function onBoxKey(index: number, event: KeyboardEvent<HTMLInputElement>) {
    const box = event.currentTarget
    const atStart = box.selectionStart === 0 && box.selectionEnd === 0
    const atEnd = box.selectionStart === box.value.length
    if (event.key === 'Backspace' && box.value === '' && index > 0) {
      event.preventDefault()
      applyEdit(backspaceGroup(groups, index))
    } else if (event.key === 'ArrowLeft' && atStart && index > 0) {
      event.preventDefault()
      boxes.current[index - 1]?.focus()
    } else if (event.key === 'ArrowRight' && atEnd && index < GROUPS - 1) {
      event.preventDefault()
      const next = boxes.current[index + 1]
      next?.focus()
      next?.setSelectionRange(0, 0)
    }
  }

  function onBoxPaste(index: number, event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault()
    applyEdit(pasteIntoGroup(groups, index, event.clipboardData.getData('text')))
  }

  const stage = stageOf(step)
  const number = stepNumber(step === 'phone' && !unlocked ? 'phone' : step)
  const wait = resendWait(sentAt, now)
  const error = invalid ? <p role="alert" className="gift-error">{t(invalid)}</p> : null
  const heading = (title: MessageKey, lead?: string) => <header className="page-heading gift-heading">
    <h1>{accentParts(t(title)).map((part, index) => part.accent ? <em key={index}>{part.text}</em> : <span key={index}>{part.text}</span>)}</h1>
    {lead ? <p className="page-lead">{lead}</p> : null}
  </header>
  const primary = (label: MessageKey, disabled: boolean) => <div className="actions">
    <button type="submit" className="primary" disabled={disabled} aria-disabled={busy || undefined}>{t(label)}<Icon name="arrow" /></button>
  </div>
  const filled = stage === 'code' ? joinedCode(groups).length : 9

  return <section className="gift-claim" data-stage={stage}>
    <div className="gift-claim-stage"><ClaimPaper stage={stage} filled={filled} /></div>
    <div className="gift-claim-panel">
      {number ? <p className="gift-step">
        <span className="gift-dashes" aria-hidden="true">{[1, 2, 3].map((dash) => <i key={dash} data-on={dash <= number || undefined} />)}</span>
        {t('giftStep').replace('{n}', String(number))}
      </p> : null}
      {step === 'code' || step === 'wrong-code' ? <form className="gift-form" noValidate onSubmit={async (event) => {
        event.preventDefault()
        const parsed = takeCode()
        if (!parsed) return
        if (step === 'wrong-code') await once(() => open(parsed.secret, gifts))
        else setStep('phone')
      }}>
        {heading(step === 'code' ? 'giftCodeTitle' : 'giftWrongCodeTitle', t(step === 'code' ? 'giftCodeBody' : 'giftWrongCodeBody'))}
        <div className="gift-code" role="group" aria-labelledby={`${ids}-code`} data-invalid={invalid ? true : undefined}>
          <span id={`${ids}-code`} className="visually-hidden">{t('giftCodeLabel')}</span>
          {groups.map((group, index) => <Fragment key={index}>
            {index > 0 ? <span className="gift-code-dash" aria-hidden="true" /> : null}
            <input ref={(element) => { boxes.current[index] = element }} value={group}
              aria-label={t('giftCodePart').replace('{n}', String(index + 1))} aria-invalid={invalid ? true : undefined}
              onChange={(event) => applyEdit(editGroup(groups, index, event.target.value))}
              onKeyDown={(event) => onBoxKey(index, event)} onPaste={(event) => onBoxPaste(index, event)}
              autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} inputMode="text"
              enterKeyHint={index === GROUPS - 1 ? 'go' : 'next'} placeholder="···" />
          </Fragment>)}
        </div>
        {error}
        {primary('giftContinue', !isCodeComplete(groups))}
        {step === 'code' ? <details className="gift-where">
          <summary>{t('giftCodeWhere')}</summary>
          <p>{t('giftCodeWhereBody')}</p>
        </details> : null}
      </form> : null}
      {step === 'phone' && code ? (!unlocked
        ? <div className="gift-form">{heading('giftSignInTitle', t('giftSignInBody'))}
          <div className="actions"><a className="button primary" href={href('account')}>{t('giftSignIn')}<Icon name="arrow" /></a></div>
          <button type="button" className="quiet gift-quiet" onClick={() => setStep('code')}><Icon name="back" />{t('giftChangeCode')}</button></div>
        : <form className="gift-form" noValidate onSubmit={(event) => { event.preventDefault(); void once(askSms) }}>
          {heading('giftPhoneTitle', t('giftPhoneBody'))}
          <div className="gift-phone">
            <label className="gift-country">
              <span className="visually-hidden">{t('giftCountryLabel')}</span>
              <select value={country} onChange={(event) => { setCountry(event.target.value); setInvalid(null) }}>
                {countries.map((item) => <option key={item.id} value={item.id}>+{DIAL_CODES[item.id]} · {item.name}</option>)}
              </select>
            </label>
            <label className="gift-number">
              <span className="visually-hidden">{t('giftPhoneLabel')}</span>
              <input value={phone} onChange={(event) => { setPhone(event.target.value); setInvalid(null) }} type="tel" autoComplete="tel" inputMode="tel"
                placeholder={t('giftPhoneLabel')} aria-invalid={invalid ? true : undefined} />
            </label>
          </div>
          {error}
          {primary('giftSendSms', busy || phone.trim() === '')}
          <button type="button" className="quiet gift-quiet" onClick={() => { setInvalid(null); setStep('code') }}><Icon name="back" />{t('giftChangeCode')}</button>
        </form>) : null}
      {step === 'sms' ? <form className="gift-form" noValidate onSubmit={(event) => { event.preventDefault(); void once(checkSms) }}>
        {heading('giftSmsTitle', t('giftSmsBody').replace('{tel}', sentTo ?? ''))}
        <label>
          <span className="visually-hidden">{t('giftSmsLabel')}</span>
          <input className="gift-sms-input" value={sms} onChange={(event) => { setSms(event.target.value.replace(/\D/g, '').slice(0, 8)); setInvalid(null) }}
            autoComplete="one-time-code" inputMode="numeric" placeholder="······" aria-invalid={invalid ? true : undefined} autoFocus />
        </label>
        {error}
        {primary('giftOpenPostcard', busy || sms.trim() === '')}
        <div className="gift-nosms">
          <p>{t('giftNoSms')}</p>
          <button type="button" className="quiet gift-quiet" disabled={busy || wait > 0} onClick={() => void once(askSms)}>
            {wait > 0 ? t('giftResendIn').replace('{s}', String(wait)) : t('giftResend')}
          </button>
          <button type="button" className="quiet gift-quiet" onClick={toPhone}>{t('giftChangeNumber')}</button>
        </div>
      </form> : null}
      {step === 'opening' ? <div role="status" className="gift-form gift-opening">{heading('giftOpening')}
        <span className="gift-progress" aria-hidden="true"><i /></span>
        {slow ? <p className="page-lead">{t('giftSlow')}</p> : null}</div> : null}
      {step === 'done' ? <div className="gift-form">{heading('giftDoneTitle', t('giftDoneBody'))}
        <div className="actions"><a className="button primary" href={href('scan')}>{t('scan')}<Icon name="arrow" /></a></div></div> : null}
      {step === 'none' ? <div className="gift-form">{heading('giftNoneTitle', t('giftNoneBody'))}
        <div className="actions"><button type="button" className="primary" onClick={toPhone}>{t('giftChangeNumber')}</button></div></div> : null}
      {step === 'unreached' && code ? <div className="gift-form">{heading('giftFailedTitle', t('giftNetwork'))}
        <div className="actions"><button type="button" className="primary" onClick={() => void once(() => open(code.secret, gifts))}>{t('giftTryAgain')}</button></div></div> : null}
      {step === 'failed' ? <div className="gift-form">{heading('giftFailedTitle', t('giftFailedBody'))}
        <div className="actions"><button type="button" className="primary" onClick={toPhone}>{t('giftTryAgain')}</button></div></div> : null}
    </div>
  </section>
}

/** X4T-P9R-K12, as written on the card: capitals, dashes after every three. */
export const groupCode = formatCode
