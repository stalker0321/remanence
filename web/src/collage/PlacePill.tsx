import { Icon } from '../ui/Primitives'
import { StampPrint, frontColors } from './CardBack'
import type { Scene } from './prepare'
import type { PostcardBackStamp } from './postcardBackStamp'
import { backFace, paletteFor, paletteOf, useStampArt, type Lang } from './postcardStamps'

/**
 * "Place & date" under the preview: the back's own stamp, small, and the place
 * and date once they are chosen, else the action's name. Nothing is ever cut:
 * the date moves under a place that needs the whole line, and a long place
 * wraps. Android `PostcardPlacePill` is the same control.
 */
export function PlacePill({ scene, stamp, lang, label, onClick }: {
  scene: Scene
  stamp: PostcardBackStamp | null
  lang: Lang
  label: string
  onClick: () => void
}) {
  const art = useStampArt(stamp?.cityId != null)
  const face = backFace(stamp, lang, art)
  const words = [face.place, face.date].filter((word): word is string => !!word)
  return (
    <button type="button" className="creator-back-place" data-testid="creator-back-place" aria-haspopup="dialog"
      aria-label={words.length > 0 ? `${label}: ${words.join(' · ')}` : label} onClick={onClick}>
      <span className="place-pill-stamp" aria-hidden="true"><StampPrint face={face} palette={paletteOf(paletteFor(frontColors(scene)))} /></span>
      <span className="place-pill-words"><span className="place-pill-line">
        {words.length > 0 ? words.map((word) => <span key={word}>{word}</span>) : <span>{label}</span>}
      </span></span>
      <Icon name={words.length > 0 ? 'next' : 'plus'} />
    </button>
  )
}
