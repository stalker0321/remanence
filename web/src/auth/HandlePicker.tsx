import { useEffect, useRef, useState } from 'react'
import type { MessageKey } from '../i18n/catalog'
import type { SessionStore } from '../session/session'
import { claimHandle, readHandle } from './claimHandle'
import { AuthError } from './errors'
import type { ApiTransport } from './http'
import { explainFailure } from './notice'
import { lostRequest } from './reach'

/**
 * The one step that gives an account its permanent handle: before the first
 * postcard is made, or from Settings. Once the server takes it the session
 * carries it, and whoever showed this screen moves on by itself.
 */
export function HandlePicker({ t, store, transport }: {
  t: (key: MessageKey) => string
  store: SessionStore
  transport: ApiTransport
}) {
  const [handle, setHandle] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<MessageKey | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => {
    input.current?.focus()
    // Another device may have picked it already; then there is nothing to ask.
    const check = new AbortController()
    readHandle(store, transport, check.signal).catch(() => undefined)
    return () => { check.abort(); request.current?.abort(); request.current = null }
  }, [])

  async function save() {
    if (request.current !== null) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setProblem(null)
    try {
      await claimHandle(store, transport, handle, controller.signal)
    } catch (error) {
      if (controller.signal.aborted) return
      setProblem(lostRequest(error) ? 'recipientUnreached' : explainFailure(error))
      if (error instanceof AuthError && (error.code === 'HANDLE_TAKEN' || error.code === 'HANDLE_INVALID')) input.current?.focus()
    } finally {
      if (request.current === controller) {
        request.current = null
        setBusy(false)
      }
    }
  }

  const refused = problem === 'handleTaken' || problem === 'handleInvalid'
  return <section className="card recipient-picker" data-testid="handle_picker">
    <header className="page-heading"><h1>{t('accountHandleTitle')}</h1><p className="page-lead">{t('handleOnceBody')}</p></header>
    <form className="handle-form" onSubmit={(event) => { event.preventDefault(); void save() }}>
      <label>
        {t('handleLabel')}
        <input ref={input} name="handle" value={handle} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          maxLength={31} readOnly={busy} aria-invalid={refused || undefined} aria-describedby="handle-rule"
          onChange={(event) => { setHandle(event.target.value); setProblem(null) }} />
      </label>
      <p id="handle-rule" className="field-hint" role={problem === 'handleInvalid' ? 'alert' : undefined}>{t('handleInvalid')}</p>
      {problem !== null && problem !== 'handleInvalid' ? <p className="notice notice--warning" role="alert">{t(problem)}</p> : null}
      <div className="actions"><button type="submit" className="primary" disabled={busy || handle.trim() === ''}>{t(busy ? 'accountWorking' : 'atomicFinishHandle')}</button></div>
    </form>
  </section>
}
