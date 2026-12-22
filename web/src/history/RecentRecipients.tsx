import { useEffect, useRef, useState } from 'react'
import type { ApiTransport } from '../auth/http'
import type { MessageKey } from '../i18n/catalog'
import type { SessionStore } from '../session/session'
import { recentRecipients, type RecentRecipient } from './api'

export interface Recents {
  rows: RecentRecipient[] | null
  loading: boolean
  failed: boolean
  /** Loads once; a later call only retries after a failure. */
  load: () => void
  /** False once the account that loaded these people is gone. */
  alive: () => boolean
}

/** People this account sent to. No request until the field or the list is used; a suggestion is never confirmation. */
export function useRecents(store: SessionStore, transport: ApiTransport): Recents {
  const view = store.getSnapshot()
  const owner = `${view.accountId}:${view.generation}`
  const [held, setHeld] = useState<{ owner: string; rows: RecentRecipient[] | null; failed: boolean; loading: boolean } | null>(null)
  const request = useRef<AbortController | null>(null)
  // Another account or a new session never sees the previous one's people.
  useEffect(() => () => { request.current?.abort(); request.current = null }, [owner])
  const mine = held?.owner === owner ? held : null
  const alive = () => { const live = store.getSnapshot(); return `${live.accountId}:${live.generation}` === owner }
  function load() {
    if (!alive() || mine?.rows || request.current !== null) return
    const controller = new AbortController()
    request.current = controller
    const settle = (rows: RecentRecipient[] | null) => {
      if (request.current !== controller) return
      request.current = null
      if (alive()) setHeld({ owner, rows, failed: rows === null, loading: false })
    }
    setHeld({ owner, rows: null, failed: false, loading: true })
    recentRecipients(store, transport, controller.signal).then(settle, () => settle(null))
  }
  return { rows: mine?.rows ?? null, loading: mine?.loading ?? false, failed: mine?.failed ?? false, load, alive }
}

/** Who fits what is typed, with or without "@": names that start with it first, each group freshest first. */
export function matchingRecipients(rows: readonly RecentRecipient[], typed: string): RecentRecipient[] {
  const query = typed.trim().replace(/^@/, '').toLowerCase()
  const starts = rows.filter((row) => row.handle.toLowerCase().startsWith(query))
  return [...starts, ...rows.filter((row) => !starts.includes(row) && row.handle.toLowerCase().includes(query))]
}

function Person({ row, disabled, onSelect }: { row: RecentRecipient; disabled: boolean; onSelect: (row: RecentRecipient) => void }) {
  return <li><button type="button" disabled={disabled} aria-label={`@${row.handle}`} onClick={() => onSelect(row)}>
    <span className="recent-monogram" aria-hidden="true">{row.handle.slice(0, 1)}</span><span className="recent-handle">@{row.handle}</span></button></li>
}

/** Right under the name field while it is in use, so it stays above the keyboard. */
export function RecipientSuggestions({ recents, typed, t, disabled, onSelect }: {
  recents: Recents; typed: string; t: (key: MessageKey) => string; disabled: boolean; onSelect: (row: RecentRecipient) => void
}) {
  const rows = matchingRecipients(recents.rows ?? [], typed)
  if (rows.length === 0) return null
  // The press must not take the focus first: the list would close under the finger.
  return <ul className="recipient-suggestions" data-testid="recipient-suggestions" aria-label={t('recentTitle')} onMouseDown={(event) => event.preventDefault()}>
    {rows.map((row) => <Person key={row.user_id} row={row} disabled={disabled} onSelect={(chosen) => { if (recents.alive()) onSelect(chosen) }} />)}
  </ul>
}

export function RecentRecipients({ recents, t, disabled, onSelect }: {
  recents: Recents; t: (key: MessageKey) => string; disabled: boolean; onSelect: (row: RecentRecipient) => void
}) {
  const [open, setOpen] = useState(false)
  const { rows, loading, failed } = recents
  return <aside className="recent" data-testid="recent-recipients">
    <button type="button" aria-label={t('recentTitle')} aria-expanded={open} disabled={disabled} onClick={() => {
      setOpen(!open)
      if (!open) recents.load()
    }}>{t('recentTitle')}</button>
    {open ? <div>
      <p>{t('recentBody')}</p>
      {loading ? <p role="status">{t('recentLoading')}</p> : null}
      {failed ? <div role="alert"><p>{t('recentUnavailable')}</p><button type="button" disabled={loading || disabled} onClick={recents.load}>{t('historyRetry')}</button></div> : null}
      {rows?.length === 0 ? <p>{t('recentEmpty')}</p> : null}
      <ul>{rows?.map((row) => <Person key={row.user_id} row={row} disabled={disabled} onSelect={(chosen) => { if (recents.alive()) onSelect(chosen) }} />)}</ul>
    </div> : null}
  </aside>
}
