import { useEffect, useRef } from 'react'
import type { Language, MessageKey } from '../i18n/catalog'
import { BlankPostcard, VeiledPostcard } from '../ui/PostcardArt'

type Translate = (key: MessageKey) => string

/** One of the received postcards the same photo could open. */
export interface ScanChoice {
  capsuleId: string
  /** The directory's name for the sender, never the sender's own claim. */
  handle: string | null
  /** The reader sent it to themselves. */
  own: boolean
  createdAt: bigint | null
  place: string | null
}

const MAX_DATE_SECONDS = 8_640_000_000_000n

/** The full day a postcard was made, in the reader's own time zone; null when the postcard does not say. */
export function chooserDate(seconds: bigint | null, language: Language, timeZone?: string): string | null {
  if (seconds === null || seconds <= 0n || seconds > MAX_DATE_SECONDS) return null
  return new Date(Number(seconds) * 1000).toLocaleDateString(language, { dateStyle: 'long', timeZone })
}

/** The matching postcards, backs up, lying one over another; one press opens one. */
export function PostcardStack({ choices, t, language, onChoose }: {
  choices: readonly ScanChoice[]; t: Translate; language: Language; onChoose: (capsuleId: string) => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  // On a phone the stack lies below the picture: bring it to the reader.
  useEffect(() => { heading.current?.focus({ preventScroll: true }); heading.current?.scrollIntoView({ block: 'start' }) }, [])
  return <div className="sender-choice" role="group" aria-label={t('chooseSender')}>
    <h2 ref={heading} tabIndex={-1}>{t('chooseSender')}</h2>
    <p>{t('chooserDetail')}</p>
    <div className="postcard-stack">
      {choices.map((choice, position) => <button key={choice.capsuleId} type="button" className="postcard-back" onClick={() => onChoose(choice.capsuleId)}>
        <span className="postcard-back-words">
          <span className="postcard-back-sender">{choice.own ? t('chooserOwn') : choice.handle ? `@${choice.handle}` : `${t('senderUnknown')} ${position + 1}`}</span>
          <span>{chooserDate(choice.createdAt, language) ?? t('chooserUnknownDate')}</span>
          {choice.place ? <span>{choice.place}</span> : null}
        </span>
        <span className="postcard-back-stamp" aria-hidden="true" />
      </button>)}
    </div>
  </div>
}

/** Why no postcard opened, when the reason deserves its own screen. */
export type ScanFailure = 'unsupported' | 'media' | 'empty'

const FAILURES: Partial<Record<MessageKey, ScanFailure>> = {
  openUnsupported: 'unsupported', mediaFailedTitle: 'media', emptyIndex: 'empty',
}

export function scanFailure(notice: MessageKey): ScanFailure | null {
  return FAILURES[notice] ?? null
}

const WORDS: Record<ScanFailure, readonly [MessageKey, MessageKey]> = {
  unsupported: ['openUnsupported', 'openUnsupportedBody'],
  media: ['mediaFailedTitle', 'mediaFailedBody'],
  empty: ['emptyIndex', 'emptyIndexBody'],
}

/** Only a postcard from a newer version offers a refresh; a lost connection only ever asks to try again. */
export function ScanFailurePanel({ failure, t, onRetry, onClose, onRefresh }: {
  failure: ScanFailure; t: Translate; onRetry: () => void; onClose: () => void; onRefresh: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  // The pressed button is gone with the camera view: the reader continues from here.
  useEffect(() => { heading.current?.focus() }, [failure])
  const [title, body] = WORDS[failure]
  return <div className="quiet-notice" data-scan-failure={failure}>
    {failure === 'empty' ? <BlankPostcard /> : <VeiledPostcard />}
    <h2 ref={heading} tabIndex={-1}>{t(title)}</h2>
    <p>{t(body)}</p>
    <div className="actions">
      {failure === 'unsupported' ? <button type="button" className="primary" onClick={onRefresh}>{t('accessRefresh')}</button> : null}
      <button type="button" className={failure === 'media' ? 'primary' : undefined} onClick={onRetry}>{t('accessRetry')}</button>
      <button type="button" className="quiet" onClick={onClose}>{t('closeSheet')}</button>
    </div>
  </div>
}
