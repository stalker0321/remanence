import type { NoteDraft } from './note'
import type { PhotoDraft } from './photos'
import type { MusicDraft } from './music'
import type { RecipientDraft } from './recipient'

/**
 * "Done" after a sent postcard: nothing of the sent one may linger, so a second
 * postcard starts from the recipient step with an empty draft. The account and
 * its keys stay as they are.
 */
export function resetCreateDraft(drafts: { recipient: RecipientDraft; note: NoteDraft; photos: PhotoDraft; music: MusicDraft }): void {
  drafts.photos.wipe()
  drafts.note.wipe()
  drafts.music.wipe()
  drafts.recipient.restart()
}
