import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import type { MessageKey } from '../i18n/catalog'
import { whenAnswered, type PostcardBilling, type ReceivedReplyStamp } from '../billing/postcardBilling'
import { fill } from './copy'
import { BigStamp, LogoStamp, StampSlot } from './stampArt'
import { creditPress, peekSpot, startReveal, type RevealPhase } from './replyStamp'
import { haptics } from '../ui/haptics'
import './ordered.css'

type T = (key: MessageKey) => string

/**
 * The quiet card on a "done" screen: one tap puts a stamp behind the sent
 * postcard, one tap takes it out. With an empty booklet the tap opens it.
 * A real stamp goes only to another person, behind a postcard they open.
 */
export function ReplyStampCard({ billing, sendId, from, recipient, opensHere = false, onEmpty, t }: {
  billing: PostcardBilling
  /** The sent postcard: its capsule id, or the print order's id. */
  sendId: string
  /** The sender, as the finder of the stamp will read it. */
  from: string | null
  /** "@name", or null when the postcard goes to oneself. */
  recipient: string | null
  /** The sent postcard can be opened on this device, so the beta note makes sense. */
  opensHere?: boolean
  onEmpty: () => void
  t: T
}) {
  // Every attach and undo moves the balance, so the entitlements tell when to look again.
  const { printedBalance, serverStamps } = useSyncExternalStore(billing.subscribe, billing.getSnapshot, billing.getSnapshot)
  const stamp = billing.replyStamp(sendId)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (stamp?.state === 'received' || (serverStamps && (!opensHere || recipient === null))) return null
  const attach = () => {
    setBusy(true)
    whenAnswered(billing.attachReplyStamp(sendId, from), (result) => {
      setBusy(false)
      setFailed(result === 'failed')
      if (result === 'no-stamps') onEmpty()
      else if (result === 'attached') haptics.stampPress()
    })
  }
  const detach = () => {
    setBusy(true)
    whenAnswered(billing.detachReplyStamp(sendId), (returned) => {
      setBusy(false)
      setFailed(!returned)
      if (returned) haptics.tick()
    })
  }
  if (stamp) return <div className="reply-stamp is-attached" data-testid="reply_stamp_card">
    <span className="reply-stamp-art" aria-hidden="true"><StampSlot /></span>
    <span className="reply-stamp-words" role="status"><span>{t('orderedReplyAttached')}</span>
      <small>{failed ? t('recipientUnreached') : fill(t('orderedReplyLeft'), { n: printedBalance })}</small>
      {billing.isLab && !serverStamps && opensHere ? <small data-testid="reply_stamp_lab">{t('orderedReplyLab')}</small> : null}</span>
    <button type="button" className="quiet" data-testid="reply_stamp_undo" disabled={busy} onClick={detach}>{t('orderedReplyUndo')}</button>
  </div>
  const hint = failed ? t('recipientUnreached') : printedBalance < 1 ? t('orderedReplyEmpty') : recipient ? fill(t('orderedReplyHint'), { name: recipient }) : t('orderedReplyHintPlain')
  return <button type="button" className="reply-stamp" data-testid="reply_stamp_card"
    disabled={busy} onClick={attach}>
    <span className="reply-stamp-art"><BigStamp word={t('orderedStampWord')} reply={t('orderedReplyFace')} /></span>
    <span className="reply-stamp-words"><span>{t('orderedReplyTitle')}</span><small>{hint}</small></span>
  </button>
}

/** The stamp's edge behind the opened postcard. It lives inside the card's own box, under it. */
export function PeekingStamp({ capsuleId, onTake, t }: { capsuleId: string; onTake: () => void; t: T }) {
  const spot = peekSpot(capsuleId)
  const style = { '--u': spot.u, '--v': spot.v, '--x': spot.x, '--y': spot.y, '--r': `${spot.rotate}deg`, '--dx': spot.dx, '--dy': spot.dy } as CSSProperties
  return <button type="button" className="peek-stamp" data-testid="peek_stamp" data-spot={spot.name} style={style} aria-label={t('orderedReplyTake')}
    onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onTake() }}>
    <BigStamp word={t('orderedStampWord')} reply={t('orderedReplyFace')} />
  </button>
}

/**
 * After the postcard closed: its stamp rests in the middle, the counter above
 * goes N → N+1, and the scene fades to Home by itself. A tap ends it sooner.
 */
export function ReplyStampReveal({ gift, onDone, t }: { gift: ReceivedReplyStamp; onDone: () => void; t: T }) {
  const [phase, setPhase] = useState<RevealPhase>('arriving')
  const clock = useRef<ReturnType<typeof startReveal> | null>(null)
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    const press = creditPress(haptics.stampPress)
    const running = startReveal((next) => { press(next); if (next === 'done') done.current(); else setPhase(next) })
    clock.current = running
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' && event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      running.finish()
    }
    document.addEventListener('keydown', onKey)
    return () => { running.stop(); document.removeEventListener('keydown', onKey) }
  }, [])
  const after = gift.balanceBefore + 1
  return <div className={`stamp-reveal is-${phase}`} data-testid="stamp_reveal" onClick={() => clock.current?.finish()}>
    <span className="printed-pill has-balance stamp-reveal-counter" data-testid="stamp_reveal_counter" aria-hidden="true">
      <LogoStamp /><span className="stamp-reveal-count"><span>{gift.balanceBefore}</span><span>{after}</span></span>
    </span>
    <div className="stamp-reveal-scene">
      <BigStamp className="stamp-reveal-stamp" word={t('orderedStampWord')} reply={t('orderedReplyFace')} />
      <p role="status">{t('orderedReplyReceived')}{gift.from ? <small>{fill(t('orderedReplyFrom'), { name: gift.from })}</small> : null}</p>
    </div>
  </div>
}
