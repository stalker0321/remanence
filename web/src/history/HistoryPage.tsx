import { useEffect, useRef, useState } from 'react'
import type { ApiTransport } from '../auth/http'
import type { Language, MessageKey } from '../i18n/catalog'
import { href } from '../router/route'
import type { SessionStore } from '../session/session'
import { cancelOutgoing, HistoryError, historyKey, outgoing, type OpenedEvent, type HistoryItem, type HistoryStatus } from './api'
import { Icon } from '../ui/Primitives'
import { BlankPostcard, Postmark, type PostmarkKind } from '../ui/PostcardArt'

type Translate = (key: MessageKey) => string
const statuses: Record<HistoryStatus, MessageKey> = {
  DRAFT: 'historyDraft', ABORTED: 'historyAborted', READY: 'historyReady', OPENED: 'historyOpenedState',
  REVOKED: 'historyRevokedState', PENDING: 'historyPending', CLAIMED: 'historyClaimed',
  CANCELLED: 'historyCancelledState', EXPIRED: 'historyExpired', UNSUPPORTED: 'historyUnsupported',
}
const OVER: readonly HistoryStatus[] = ['REVOKED', 'CANCELLED', 'EXPIRED', 'ABORTED']
/** The mark a postcard carries; drafts and unknown states carry none. */
export function postmarkOf(status: HistoryStatus): PostmarkKind | null {
  if (status === 'OPENED') return 'inked'
  if (OVER.includes(status)) return 'faded'
  return status === 'READY' || status === 'PENDING' || status === 'CLAIMED' ? 'waiting' : null
}
/** Mounted with an owner/generation key: private rows never survive a session change. */
export function HistoryPage({ store, transport, t, language, onCancelled, stampBehind, fresh = [] }: {
  /** Postcards opened since the last look: their rows are highlighted for this visit. */
  fresh?: readonly Pick<OpenedEvent, 'capsuleId'>[]
  /** Says whether a reply stamp came back to the booklet. */
  onCancelled?: (capsuleId: string) => boolean | Promise<boolean>
  /** Whether this postcard still holds a reply stamp that cancelling returns. */
  stampBehind?: (capsuleId: string) => boolean
  store: SessionStore; transport: ApiTransport; t: Translate; language: Language
}) {
  const owner = useRef(store.getSnapshot())
  const heading = useRef<HTMLHeadingElement>(null)
  const request = useRef<AbortController | null>(null)
  const mounted = useRef(false)
  const [rows, setRows] = useState<HistoryItem[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(owner.current.accountId !== null && owner.current.phase !== 'signed-out')
  const [failed, setFailed] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [notice, setNotice] = useState<MessageKey | null>(null)
  const signedIn = owner.current.accountId !== null && owner.current.phase !== 'signed-out'
  const alive = () => mounted.current && store.getSnapshot().generation === owner.current.generation
    && store.getSnapshot().accountId === owner.current.accountId

  async function load(next: string | null) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setFailed(false)
    // A refresh must not leave stale cancellation buttons or active codes visible.
    if (next === null) { setRows([]); setCursor(null) }
    try {
      const page = await outgoing(store, transport, next, controller.signal)
      if (!alive() || request.current !== controller) return
      if (next !== null && (page.next_cursor === next || page.items.some((item) => rows.some((old) => historyKey(old) === historyKey(item))))) throw new HistoryError('invalid')
      setRows(next === null ? page.items : [...rows, ...page.items])
      setCursor(page.next_cursor)
    } catch {
      if (alive() && request.current === controller) setFailed(true)
    } finally {
      if (alive() && request.current === controller) { request.current = null; setLoading(false) }
    }
  }
  useEffect(() => {
    mounted.current = true
    heading.current?.focus()
    if (signedIn) void load(null)
    return () => { mounted.current = false; request.current?.abort() }
    // This component is keyed by the entire session generation in App.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function cancel(row: HistoryItem) {
    // Ref guard also fences double clicks before React commits disabled buttons.
    if (request.current || !alive()) return
    const controller = new AbortController()
    request.current = controller
    setCancelling(true)
    setNotice('historyCancelling')
    try {
      await cancelOutgoing(store, transport, row, controller.signal)
      // A reply stamp behind a cancelled postcard goes back to its owner.
      const returned = await onCancelled?.(row.capsule_id) ?? false
      if (!alive()) return
      setNotice(returned ? 'historyStampReturned' : 'historyCancelled')
    } catch (error) {
      if (!alive()) return
      setNotice(error instanceof HistoryError && error.kind === 'conflict' ? 'historyConflict' : 'historyUnknown')
    } finally {
      if (alive()) {
        request.current = null
        setCancelling(false)
        heading.current?.focus()
        void load(null)
      }
    }
  }
  return <section className="card history" data-testid="history-page">
    <header className="page-heading"><h1 ref={heading} tabIndex={-1}>{t('historyTitle')}</h1>
    <p className="page-lead">{t('historyBody')}</p></header>
    {!signedIn ? <div className="empty-state empty-state--postcard"><BlankPostcard /><p>{t('historyAuth')}</p><div className="actions"><a className="button primary" href={href('account')}>{t('signInToHistory')}<Icon name="arrow" /></a></div></div> : <>
      {notice ? <p role="status" data-testid="history-result">{t(notice)}</p> : null}
      {loading ? <p role="status">{t('historyLoading')}</p> : null}
      {failed ? <div role="alert"><p>{t('historyUnavailable')}</p><button type="button" disabled={loading || cancelling} onClick={() => { void load(cursor) }}>{t('historyRetry')}</button></div> : null}
      {!loading && !failed && rows.length === 0 ? <div className="empty-state empty-state--postcard"><BlankPostcard /><h2>{t('historyEmptyTitle')}</h2><p data-testid="history-empty">{t('historyEmpty')}</p><div className="actions"><a className="button primary" href={href('create')}>{t('make')}<Icon name="arrow" /></a><button type="button" className="quiet" disabled={cancelling} onClick={() => { setNotice(null); void load(null) }}>{t('historyRefresh')}</button></div></div> : null}
      <ol className="history-list" aria-busy={loading || cancelling}>
        {rows.map((row) => <HistoryRow key={historyKey(row)} row={row} t={t} language={language} fresh={row.status === 'OPENED' && fresh.some((event) => event.capsuleId === row.capsule_id)}
          disabled={loading || cancelling || failed} alive={alive} returnsStamp={row.cancel_action !== null && stampBehind?.(row.capsule_id) === true} onCancel={() => { void cancel(row) }} />)}
      </ol>
      {cursor && !failed ? <button type="button" disabled={loading || cancelling} onClick={() => { void load(cursor) }}>{t('historyMore')}</button> : null}
      {rows.length > 0 || loading || failed ? <button type="button" className="quiet history-refresh" disabled={loading || cancelling} onClick={() => { setNotice(null); void load(null) }}>{t('historyRefresh')}</button> : null}
    </>}
  </section>
}

export function HistoryRow({ row, t, language, disabled, alive, returnsStamp, onCancel, fresh = false }: {
  /** Opened since the last look at History. */
  fresh?: boolean
  returnsStamp: boolean
  row: HistoryItem; t: Translate; language: Language; disabled: boolean; alive: () => boolean; onCancel: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  const [copy, setCopy] = useState<MessageKey | null>(null)
  const keep = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => { if (confirm) keep.current?.focus() }, [confirm])
  const date = (value: string) => <time dateTime={value}>{new Date(value).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })}</time>
  const dates: [MessageKey, string | null][] = [
    ['historyCreated', row.created_at], ['historyPublished', row.published_at], ['historyExpires', row.expires_at],
    ['historyOpened', row.first_opened_at], ['historyRevoked', row.revoked_at], ['historyDeadline', row.cancel_deadline],
  ]
  const code = row.locator.code
  const mark = postmarkOf(row.status)
  // The day it was sent never changes; the opening is told beside it, and its day is stamped.
  const opened = mark === 'inked' && row.first_opened_at ? new Date(row.first_opened_at) : null
  return <li data-history-key={historyKey(row)} data-over={mark === 'faded' || undefined} data-fresh={fresh || undefined}>
    <details onToggle={(event) => { if (!event.currentTarget.open) { setConfirm(false); setCopy(null) } }}>
      <summary><span className="history-name">{fresh ? <i className="unread-dot" aria-hidden="true" /> : null}{row.recipient.is_self ? t('historySelf') : row.recipient.handle ? `@${row.recipient.handle}` : row.recipient.hint ?? t('historyRecipient')}</span>
        <span className="history-when" data-testid="history-sent">{t(row.published_at ? 'historyPublished' : 'historyCreated')} · {date(row.published_at ?? row.created_at)}</span>
        <span className="history-state">{t(statuses[row.status])}{row.status === 'OPENED' && row.first_opened_at ? <> · {date(row.first_opened_at)}</> : null}</span>
        {mark ? <Postmark kind={mark} day={opened?.toLocaleDateString(language, { day: 'numeric' })} month={opened?.toLocaleDateString(language, { month: 'short' }).replace(/\.$/, '').toLocaleLowerCase(language)} /> : null}</summary>
      {code ? <div className="history-code"><p>{t('historyCode')}: <code>{code}</code></p>
        <button type="button" disabled={disabled} onClick={async () => {
          if (!alive() || disabled) return
          try {
            await navigator.clipboard.writeText(code)
            if (mounted.current && alive()) setCopy('historyCopied')
          } catch { if (mounted.current && alive()) setCopy('historyCopyFailed') }
        }}>{t('historyCopy')}</button></div>
        : <p>{t(row.locator.status.startsWith('RETIRED_') ? 'historyRetiredCode' : 'historyNoCode')}</p>}
      {copy ? <p role="status">{t(copy)}</p> : null}
      {row.cancel_action ? <>
        <p>{t('historyPolicy')}</p>
        {returnsStamp ? <p className="history-stamp">{t('historyStampReturns')}</p> : null}
        {!confirm ? <button type="button" ref={cancel} disabled={disabled} onClick={() => setConfirm(true)}>{t('historyCancel')}</button>
          : <fieldset disabled={disabled}><legend>{t('historyConfirm')}</legend><div className="actions">
            <button type="button" ref={keep} onClick={() => { setConfirm(false); setTimeout(() => cancel.current?.focus(), 0) }}>{t('historyKeep')}</button>
            <button type="button" onClick={onCancel}>{t('historyConfirmCancel')}</button>
          </div></fieldset>}
      </> : null}
      <details className="history-dates"><summary>{t('historyDates')}</summary><dl>{dates.map(([label, value]) => value ? <div key={label}><dt>{t(label)}</dt><dd>{date(value)}</dd></div> : null)}</dl></details>
    </details>
  </li>
}
