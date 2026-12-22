import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Icon, type IconName } from './Primitives'

/**
 * A sheet over the page (Android `ContentSheet` / `ActionSheet`): from the
 * bottom edge on a phone, a centred panel on a wide screen. A title and a
 * close mark, an optional quiet note, then the content. Escape or the scrim
 * closes it and focus returns to what opened it. The content keeps one
 * height while its tabs change (`steady`), so nothing jumps. A view inside
 * the sheet (`back`) puts a way back before the title, and Escape takes it.
 */
export function Sheet({ title, onClose, closeLabel, note, testId, steady = false, open = true, back, children }: {
  /** A closed sheet stays mounted but hidden, keeping its fields' state in the page. */
  open?: boolean
  title: string
  onClose: () => void
  closeLabel: string
  note?: string | null
  testId?: string
  steady?: boolean
  back?: { label: string; onBack: () => void; testId?: string } | undefined
  children: ReactNode
}) {
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  const escape = useRef(onClose)
  escape.current = back?.onBack ?? onClose

  useLayoutEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const node = panel.current
    const first = node?.querySelector<HTMLElement>('[data-autofocus], textarea, input, button:not(.sheet-close):not(:disabled)')
    ;(first ?? node)?.focus({ preventScroll: true })
    return () => {
      if (opener?.isConnected && !opener.closest('[inert]')) opener.focus({ preventScroll: true })
    }
  }, [open])

  // Escape closes the sheet wherever focus is (a removed control leaves it on the page).
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      escape.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <div className="sheet-layer" data-testid={testId} hidden={!open}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return
        const nodes = [...(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), label.button, [tabindex]:not([tabindex="-1"])') ?? [])]
          .filter((node) => node.getClientRects().length > 0)
        const first = nodes[0]
        const last = nodes.at(-1)
        if (!first || !last) return
        if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
          event.preventDefault()
          ;(event.shiftKey ? last : first).focus()
        }
      }}>
      <div className="sheet-scrim" aria-hidden="true" onClick={() => close.current()} />
      <div ref={panel} className={`sheet-panel${steady ? ' is-steady' : ''}`} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} tabIndex={-1}>
        <div className="sheet-head">
          {back ? <button type="button" className="sheet-return" data-testid={back.testId} onClick={back.onBack}><Icon name="back" /><span>{back.label}</span></button> : null}
          <h2 id={`${id}-title`}>{title}</h2>
          <button type="button" className="sheet-close" aria-label={closeLabel} title={closeLabel} onClick={() => close.current()}><Icon name="close" /></button>
        </div>
        {note ? <p className="sheet-note">{note}</p> : null}
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  )
}

/** One choice in a sheet: its mark on a small tile, the words, and a quiet line under them. */
export function ActionRow({ icon, label, detail, onClick, disabled, testId }: {
  icon: IconName
  label: string
  detail?: string | null
  onClick: () => void
  disabled?: boolean
  testId?: string
}) {
  return (
    <button type="button" className="action-row" data-testid={testId} disabled={disabled} onClick={onClick}>
      <span className="action-row-mark"><Icon name={icon} /></span>
      <span className="action-row-words"><span>{label}</span>{detail ? <small>{detail}</small> : null}</span>
    </button>
  )
}
