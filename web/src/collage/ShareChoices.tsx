import type { MessageKey } from '../i18n/catalog'
import { ActionRow } from '../ui/Sheet'
import type { StoryState } from './storyVideo'

export type ShareFormat = 'video' | 'picture'

/** What goes out: the film of a card with a video square, unless the picture was chosen or no film came out. */
export function shareFormat(canFilm: boolean, chosen: ShareFormat, story: StoryState): ShareFormat {
  return canFilm && chosen === 'video' && story.kind !== 'picture' ? 'video' : 'picture'
}

/**
 * The share sheet's choices (Android `CapsuleImageExportButton`). A card with a
 * video square first asks video or image; sharing and saving both follow it.
 */
export function ShareChoices({ canFilm, format, story, canShare, ready, busy, whole, t, onFormat, onShare, onSaveVideo, onSavePicture, onSaveWhole }: {
  /** The card has a video square and this browser can record its film. */
  canFilm: boolean
  format: ShareFormat
  story: StoryState
  canShare: boolean
  /** The card is painted. */
  ready: boolean
  busy: boolean
  /** The card holds more than its picture. */
  whole: boolean
  t: (key: MessageKey) => string
  onFormat: (format: ShareFormat) => void
  onShare: () => void
  onSaveVideo: () => void
  onSavePicture: () => void
  onSaveWhole: () => void
}) {
  const video = format === 'video'
  const blocked = busy || !ready || (video && story.kind !== 'ready')
  const making = video && story.kind === 'making' ? `${t('sheetPreparing')} ${Math.floor(story.share * 100)}%` : null
  return (
    <>
      {canFilm ? (
        <div className="sound-tabs share-format" role="tablist" aria-label={t('shareTitle')} data-testid="share-format">
          {(['video', 'picture'] as const).map((kind) => (
            <button key={kind} type="button" role="tab" aria-selected={format === kind} data-testid={`share-format-${kind}`} disabled={busy}
              onClick={() => onFormat(kind)}>{t(kind === 'video' ? 'contentMediaVideo' : 'exportFormatPicture')}</button>
          ))}
        </div>
      ) : null}
      {canShare ? <ActionRow icon="share" label={t('shareApps')} detail={making} testId="share-apps" disabled={blocked} onClick={onShare} /> : null}
      <ActionRow icon="download" label={t(video ? 'exportVideo' : 'exportComposition')} detail={canShare ? null : making}
        testId={video ? 'share-video' : 'share-image'} disabled={blocked} onClick={video ? onSaveVideo : onSavePicture} />
      {whole ? <ActionRow icon="postcard" label={t('exportPostcard')} testId="share-whole" disabled={busy || !ready} onClick={onSaveWhole} /> : null}
    </>
  )
}
