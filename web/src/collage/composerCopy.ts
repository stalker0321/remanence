import type { Language, MessageKey } from '../i18n/catalog'
import { fill } from '../i18n/plural'
import { translate } from '../i18n/translate'
import type { PlaceDateCopy } from './PlaceDateEditor'

/** The layout step's words, by the names the composer uses. The copy itself lives in `i18n/locales`. */
export function composerCopy(lang: Language) {
  const t = (key: MessageKey) => translate(lang, key)
  const placeDate: PlaceDateCopy = {
    title: t('placeDateTitle'), place: t('placeDatePlace'), placeHint: t('placeDatePlaceHint'),
    suggestions: t('placeDateSuggestions'), ownPlace: (place) => fill(t('placeDateOwnPlace'), { place }),
    date: t('placeDateDate'), today: t('placeDateToday'), pickDate: t('placeDatePickDate'),
    reset: t('placeDateReset'), done: t('placeDateDone'), cancel: t('placeDateCancel'),
  }
  return {
    prev: t('composerPrev'), next: t('composerNext'),
    count: (index: number, total: number) => fill(t('composerCount'), { index: index + 1, total }),
    branch: (branch: string) => fill(t('composerBranch'), { branch }),
    slot: (index: number) => fill(t('composerSlot'), { index: index + 1 }),
    zoomIn: t('composerZoomIn'), zoomOut: t('composerZoomOut'),
    panUp: t('composerPanUp'), panDown: t('composerPanDown'), panLeft: t('composerPanLeft'), panRight: t('composerPanRight'),
    reset: t('composerReset'), freeze: t('composerFreeze'), preparing: t('composerPreparing'), frozen: t('composerFrozen'),
    noRecipient: t('composerNoRecipient'), noSender: t('composerNoSender'),
    noteOverflow: t('composerNoteOverflow'), noteMissing: t('composerNoteMissing'), noFit: t('composerNoFit'),
    letterMark: t('letterMark'), letterTitle: t('letterTitle'), flip: t('backFlip'),
    backPlace: t('composerBackPlace'), backFrom: t('backFrom'),
    stamp: (name: string, index: number, count: number) => fill(t('composerStamp'), { name, index, count }),
    postmark: t('composerPostmark'), placeDate,
    notReady: t('composerNotReady'), locked: t('composerLocked'), empty: t('composerEmpty'), preview: t('composerPreview'),
    /** Shown instead of an internal error; the detail stays in a data attribute for diagnostics. */
    failed: t('composerFailed'),
    adjustTitle: t('composerAdjustTitle'), adjustHint: t('composerAdjustHint'),
    transform: (z: number, x: number, y: number) => fill(t('composerTransform'), { z: z.toFixed(2), x: x.toFixed(1), y: y.toFixed(1) }),
  }
}
