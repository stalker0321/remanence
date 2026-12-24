import { arrayBuffer } from '../protocol/bytes'
import type { SessionStore } from '../session/session'
import type { PublicSession } from '../session/session'
import { CollageError } from './errors'
import type { OpenedPostcard } from './open'
import type { Scene } from './prepare'
import type { PostcardBackStamp } from './postcardBackStamp'
import type { ManifestVideo, ManifestVoice } from './wire'

export interface UrlPort {
  create(bytes: Uint8Array, type: string): string
  revoke(url: string): void
}

export interface HeldSheet {
  /** Which postcard this is, for a reply stamp that waits behind it. */
  capsuleId?: string | null
  scene: Scene
  photos: ReadonlyMap<string, string>
  artwork: string | null
  letter: string | null
  /** Place, date and stamp on the white back; null draws the plain back. */
  backStamp?: PostcardBackStamp | null
  /** Sent to oneself: the back has no sender line. */
  selfAddressed?: boolean
  /** The voice note's length and peaks (drawn in the band). */
  voice: ManifestVoice | null
  /** The voice note's sound as an object URL, revoked with the sheet. */
  sound: string | null
  /** The video square's poster and length. */
  video: ManifestVideo | null
  /** The video square's MP4 as an object URL, revoked with the sheet. */
  film: string | null
}

export const browserUrls: UrlPort = {
  create(bytes, type) {
    return URL.createObjectURL(new Blob([arrayBuffer(bytes)], { type }))
  },
  revoke(url) {
    URL.revokeObjectURL(url)
  },
}

/**
 * One admitted sheet. Bytes and object URLs are dropped on every phase
 * except presentation-admitted. Hold happens while the phase is still
 * postcard-matched, and the following admit does not clear it.
 */
export class PresentationMemory {
  #sheet: HeldSheet | null = null
  #bytes: Uint8Array[] = []
  #urls: string[] = []
  #listeners = new Set<() => void>()

  constructor(private readonly urls: UrlPort = browserUrls) {}

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  getSnapshot = (): HeldSheet | null => this.#sheet

  hold(view: PublicSession, opened: OpenedPostcard): HeldSheet {
    if (view.phase !== 'postcard-matched') throw new CollageError('GRANT')
    this.#release()
    try {
      const photos = new Map<string, string>()
      for (const [id, bytes] of opened.photos) {
        const copy = bytes.slice()
        this.#bytes.push(copy)
        const url = this.urls.create(copy, 'image/jpeg')
        this.#urls.push(url)
        photos.set(id, url)
      }
      let artwork: string | null = null
      if (opened.artwork) {
        const copy = opened.artwork.slice()
        this.#bytes.push(copy)
        artwork = this.urls.create(copy, 'image/webp')
        this.#urls.push(artwork)
      }
      let sound: string | null = null
      if (opened.sound) {
        const copy = opened.sound.slice()
        this.#bytes.push(copy)
        sound = this.urls.create(copy, 'audio/mp4')
        this.#urls.push(sound)
      }
      let film: string | null = null
      if (opened.film) {
        const copy = opened.film.slice()
        this.#bytes.push(copy)
        film = this.urls.create(copy, 'video/mp4')
        this.#urls.push(film)
      }
      const held = { capsuleId: opened.capsuleId ?? null, scene: opened.scene, photos, artwork, letter: opened.letter, backStamp: opened.backStamp ?? null, selfAddressed: opened.selfAddressed ?? false, voice: opened.voice, sound, video: opened.video, film }
      this.#sheet = held
      this.#emit()
      return held
    } catch (error) {
      this.#release()
      throw error
    }
  }

  clear(): void {
    if (this.#sheet === null && this.#urls.length === 0) return
    this.#release()
    this.#emit()
  }

  attach(session: SessionStore): () => void {
    return session.subscribe(() => {
      if (session.getSnapshot().phase !== 'presentation-admitted') this.clear()
    })
  }

  #release(): void {
    for (const url of this.#urls) this.urls.revoke(url)
    for (const bytes of this.#bytes) bytes.fill(0)
    this.#urls = []
    this.#bytes = []
    this.#sheet = null
  }

  #emit(): void {
    for (const listener of this.#listeners) listener()
  }
}

export function showGrantedPostcard(session: SessionStore, memory: PresentationMemory, opened: OpenedPostcard): void {
  const view = session.getSnapshot()
  let owned: HeldSheet | null = null
  try {
    owned = memory.hold(view, opened)
    if (session.getSnapshot().generation !== view.generation || memory.getSnapshot() !== owned) throw new CollageError('STALE')
    session.admitPresentation()
  } catch (error) {
    if (owned !== null && memory.getSnapshot() === owned) memory.clear()
    throw error
  } finally {
    for (const bytes of opened.photos.values()) bytes.fill(0)
    opened.artwork?.fill(0)
    opened.sound?.fill(0)
    opened.film?.fill(0)
  }
}
