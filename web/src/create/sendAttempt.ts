/**
 * T326 — in-memory send-attempt coordinator for ONE existing-recipient
 * encrypted Send on the existing Create screen.
 *
 * Consumes the accepted primitives unchanged: `sealCapsule`,
 * `publishCapsule`, `fetchTransport` (ApiTransport & ByteTransport &
 * UploadTransport), `MemoryKeys`, the composer `CreatorFreeze` and the
 * T320 front-fingerprint holder's public `current()` accessor. One
 * postcard per Create visit; a failed send is retried in place with the
 * SAME sealed capsule and key (`SendHold`), so it can never become a
 * second postcard. In memory only; no durable outbox.
 *
 * Explicit caller policy (lead brief): capsuleId = one random UUID per
 * mounted Create visit; idempotencyKey = one random UUID per admitted
 * attempt; createdAtEpochSeconds = floor(now/1000) at request
 * construction (the only wall-clock value); epoch = explicit nonnegative
 * bigint Create-visit counter (module-local, advances on entry to a new
 * visit; NOT Date.now, NOT SessionStore generation, no default inside
 * buildFrozenExpression); placeLabel = null; candidateId = "ber1-" +
 * first 32 lowercase hex of SHA-256 over the accepted
 * `encodeExpression(buildFrozenExpression(freeze, epoch))` bytes for that
 * exact frozen selection + supplied epoch.
 */
import { bytesToHex } from '../protocol/bytes'
import { backStampEmpty, type PostcardBackStamp } from '../collage/postcardBackStamp'
import type { ApiTransport, ByteTransport, UploadTransport } from '../auth/http'
import { AuthError } from '../auth/errors'
import type { MemoryKeys } from '../auth/memoryKeys'
import type { SessionStore } from '../session/session'
import type { RecipientSnapshot } from './recipient'
import type { DraftPhoto } from './photos'
import type { CreatorFreeze } from './creatorFreeze'
import type { FrontStill } from './front'
import type { FrontFingerprintValue } from './frontFingerprint'
import { SealCapsuleError } from './sealErrors'
import { PublishCapsuleError } from '../sync/publishErrors'
import type { sealCapsule, SealedCapsule } from './sealCapsule'
import { sendRetryable } from './sendFeedback'
import type { publishCapsule } from '../sync/publishCapsule'

// Sealing, publishing and expression building load on first Send, not at startup.
const sealCapsuleLazy: typeof sealCapsule = async (...args) => (await import('./sealCapsule')).sealCapsule(...args)
const publishCapsuleLazy: typeof publishCapsule = async (...args) => (await import('../sync/publishCapsule')).publishCapsule(...args)

/** Create-visit epoch: module-local, resets only on app restart (native-like). */
let visitEpochCounter = 0n

/** Smallest entry allocation: one new value per mounted Create visit. */
export function nextCreateVisitEpoch(): bigint {
  visitEpochCounter += 1n
  return visitEpochCounter
}

/** Fetches the send code ahead, while the connection is still good. */
export function preloadSend(): Promise<unknown> {
  return Promise.all([import('./sealCapsule'), import('../sync/publishCapsule'), import('../collage/frozenExpression')])
}

/** What one visit has already sealed and sent; a retry continues it instead of starting over. */
export interface SendHold {
  sealed: { capsule: SealedCapsule; idempotencyKey: string } | null
  /** A publication with these bytes was started: the server may know them. */
  published: boolean
  /** The finalize request was made: the postcard may already be on its way. */
  finalizeTried: boolean
}

export const newSendHold = (): SendHold => ({ sealed: null, published: false, finalizeTried: false })

/** The synchronously captured, coherent one-visit Send input. */
export interface SendVisit {
  epoch: bigint
  capsuleId: string
  account: string | null
  bundleId: string | null
  generation: number
  keysReady: boolean
  recipient: RecipientSnapshot
  photos: readonly DraftPhoto[]
  noteText: string
  /** The long note as typed; empty when there is none. */
  letterText?: string
  /** Place, date and stamp chosen for the white back; null when none was chosen. */
  backStamp?: PostcardBackStamp | null
  /** Id of the chosen song, or null; must be the song the freeze sealed. */
  trackId: string | null
  /** The recorded voice note's MP4, or null; must be the one the freeze sealed. */
  voice?: Uint8Array | null
  /** The video square's MP4, or null; must be the one the freeze sealed. */
  video?: Uint8Array | null
  freeze: CreatorFreeze
  still: FrontStill
  fingerprint: FrontFingerprintValue
  mounted: boolean
}

export interface SendPorts {
  readonly session: SessionStore
  readonly keys: MemoryKeys
  transport: ApiTransport & ByteTransport & UploadTransport
  /** Test seams only; production passes the real primitives. */
  seal?: typeof sealCapsule
  publish?: typeof publishCapsule
}

export type SendOutcome =
  | { kind: 'sent'; readyAt: string; locator: { code: string; hint: string } | null }
  /** Validated authoritative finalize denial; same terminal one-attempt gate. */
  | { kind: 'access-denied' }
  /** Received temporary access failure. Not exhaustion or proof of rollback. */
  | { kind: 'access-unavailable' }
  /** Local preflight/seal failure, or a received error response to draft
   * creation. The latter does not prove absence or rollback of server effects. */
  | { kind: 'refused'; stage: 'preflight' | 'seal' | 'draft'; code: string }
  /** Publishing started and its final result cannot prove absence of server
   * effects (upload/finalize trouble, lost finalize, mid-flight cancel). */
  | { kind: 'unknown'; stage: string; code: string }
  /** The captured visit went stale before any publish request. */
  | { kind: 'stale' }

export type SendPreflight =
  | { ok: true }
  | { ok: false; reason: 'capability' | 'session' | 'recipient' | 'photos' | 'note' | 'music' | 'freeze' | 'still' | 'fingerprint' | 'mounted' }

function photoSignature(photos: readonly DraftPhoto[]): string {
  return photos.map((photo) => `${photo.id}:${photo.contentHash}:${photo.width}x${photo.height}`).join('|')
}

/** Re-validate the captured visit at every await boundary. Value-based, so a
 * draft edit / recipient change / retake / lock lands even if a React effect
 * has not run yet. */
function visitCurrent(visit: SendVisit, ports: SendPortsFull): boolean {
  const view = ports.session.getSnapshot()
  if (!visit.mounted) return false
  if (!ports.mountedCurrent()) return false
  if (view.accountId !== visit.account || view.bundleId !== visit.bundleId) return false
  if (view.generation !== visit.generation) return false
  if (view.phase !== 'keys-unlocked' || !visit.keysReady) return false
  const recipient = ports.recipientCurrent()
  if (recipient === null) return false
  if (recipient.userId !== visit.recipient.userId ||
      recipient.keyBundleId !== visit.recipient.keyBundleId ||
      recipient.directoryVersion !== visit.recipient.directoryVersion) return false
  if (photoSignature(ports.photosCurrent()) !== photoSignature(visit.photos)) return false
  if (ports.noteTextCurrent() !== visit.noteText) return false
  if ((ports.letterTextCurrent?.() ?? '') !== (visit.letterText ?? '')) return false
  if (ports.backStampCurrent && !sameBackStamp(ports.backStampCurrent(), visit.backStamp ?? null)) return false
  if (ports.trackIdCurrent() !== visit.trackId) return false
  if ((ports.voiceCurrent?.() ?? null) !== (visit.voice ?? null)) return false
  if ((ports.videoCurrent?.() ?? null) !== (visit.video ?? null)) return false
  if (ports.freezeCurrent() !== visit.freeze) return false
  if (ports.stillCurrent() !== visit.still) return false
  if (ports.fingerprintCurrent() !== visit.fingerprint) return false
  return true
}

/** Public read-only fence for owners that must guard UI writes after awaits. */
export function sendVisitStillCurrent(visit: SendVisit, ports: SendPortsFull): boolean {
  return visitCurrent(visit, ports)
}

/** Current-value accessors the coordinator re-reads at every fence. */
export interface SendCurrentAccessors {
  recipientCurrent(): RecipientSnapshot | null
  photosCurrent(): readonly DraftPhoto[]
  noteTextCurrent(): string
  letterTextCurrent?(): string
  /** The place, date and stamp on the back as the sender left them. */
  backStampCurrent?(): PostcardBackStamp | null
  trackIdCurrent(): string | null
  /** The recorded voice note's bytes (the same array while it is unchanged), or null. */
  voiceCurrent?(): Uint8Array | null
  /** The video square's bytes (the same array while it is unchanged), or null. */
  videoCurrent?(): Uint8Array | null
  freezeCurrent(): CreatorFreeze | null
  stillCurrent(): FrontStill | null
  fingerprintCurrent(): FrontFingerprintValue | null
  mountedCurrent(): boolean
}

export interface SendPortsFull extends SendPorts, SendCurrentAccessors {}

/** Synchronous local prerequisites. A failed preflight consumes NO attempt. */
export function sendPreflight(visit: SendVisit, ports: SendPortsFull): SendPreflight {
  if (!visit.mounted) return { ok: false, reason: 'mounted' }
  if (!ports.mountedCurrent()) return { ok: false, reason: 'mounted' }
  const view = ports.session.getSnapshot()
  if (view.phase !== 'keys-unlocked' || view.accountId === null || !visit.keysReady) {
    return { ok: false, reason: 'session' }
  }
  if (view.accountId !== visit.account || view.bundleId !== visit.bundleId || view.generation !== visit.generation) {
    return { ok: false, reason: 'session' }
  }
  if (visit.recipient.userId === '' || visit.recipient.keyBundleId === '') {
    return { ok: false, reason: 'recipient' }
  }
  if (visit.photos.length < 3 || visit.photos.length > 5) return { ok: false, reason: 'photos' }
  if (visit.trackId !== (visit.freeze.track?.trackId ?? null)) return { ok: false, reason: 'music' }
  if (((visit.voice ?? null) === null) !== ((visit.freeze.voice ?? null) === null)) return { ok: false, reason: 'music' }
  if (((visit.video ?? null) === null) !== ((visit.freeze.video ?? null) === null)) return { ok: false, reason: 'freeze' }
  if (visit.freeze.grammarId !== visit.freeze.renderedPlan.grammarId) return { ok: false, reason: 'freeze' }
  if (visit.still.bytes.length === 0) return { ok: false, reason: 'still' }
  if (visit.fingerprint.wire.length === 0) return { ok: false, reason: 'fingerprint' }
  return { ok: true }
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource))
}

/**
 * `ber1-` + first 32 lowercase hex chars of SHA-256 over the accepted
 * canonical expression bytes for this exact freeze + epoch (native
 * `GeneratorBer1Provider.candidateIdFor` rule). The builder already returns
 * the canonical owned bytes; those and the digest are wiped on every path.
 */
export async function deriveCandidateId(freeze: CreatorFreeze, epoch: bigint): Promise<string> {
  const { buildFrozenExpression } = await import('../collage/frozenExpression')
  const built = await buildFrozenExpression(freeze, epoch)
  if (!built.ok) throw new Error('expression-build-failed')
  let bytes: Uint8Array | null = built.bytes
  let digest: Uint8Array | null = null
  try {
    digest = await sha256(bytes)
    return `ber1-${bytesToHex(digest).slice(0, 32)}`
  } finally {
    bytes?.fill(0)
    bytes = null
    digest?.fill(0)
  }
}

/**
 * One admitted send attempt. `hold` belongs to the visit: passing it again
 * continues the same postcard. Callers go through the owning controller below.
 */
export async function runSendAttempt(
  visit: SendVisit,
  ports: SendPortsFull,
  signal: AbortSignal,
  hold: SendHold = newSendHold(),
): Promise<SendOutcome> {
  const seal = ports.seal ?? sealCapsuleLazy
  const publish = ports.publish ?? publishCapsuleLazy

  // ---- boundary 0: synchronous visit re-check ----
  if (!visitCurrent(visit, ports)) return { kind: 'stale' }
  const pre = sendPreflight(visit, ports)
  if (!pre.ok) return { kind: 'refused', stage: 'preflight', code: pre.reason }

  if (hold.sealed === null) {
    const createdAtEpochSeconds = BigInt(Math.floor(Date.now() / 1000))

    // ---- candidateId from the exact frozen selection + epoch ----
    let candidateId: string
    try {
      candidateId = await deriveCandidateId(visit.freeze, visit.epoch)
    } catch {
      return { kind: 'refused', stage: 'preflight', code: 'expression' }
    }
    if (!visitCurrent(visit, ports)) return { kind: 'stale' }
    if (signal.aborted) return { kind: 'stale' }

    // ---- real seal (local) ----
    let capsule: SealedCapsule
    try {
      capsule = await seal({
        session: ports.session,
        keys: ports.keys,
        freeze: visit.freeze,
        recipient: visit.recipient,
        photos: visit.photos,
        capsuleId: visit.capsuleId,
        candidateId,
        createdAtEpochSeconds,
        epoch: visit.epoch,
        frontFingerprint: visit.fingerprint.wire,
        placeLabel: null,
        letter: visit.letterText && visit.letterText.trim() !== '' ? visit.letterText : null,
        backStamp: visit.backStamp ?? null,
        voice: visit.voice ?? null,
        video: visit.video ?? null,
      })
    } catch (error) {
      if (error instanceof SealCapsuleError) {
        return { kind: 'refused', stage: 'seal', code: error.code }
      }
      return { kind: 'refused', stage: 'seal', code: 'unknown' }
    }
    if (!visitCurrent(visit, ports)) return { kind: 'stale' }
    if (signal.aborted) return { kind: 'stale' }
    hold.sealed = { capsule, idempotencyKey: crypto.randomUUID() }
  }
  const { capsule: sealed, idempotencyKey } = hold.sealed

  // ---- one real publication ----
  // Bounded per-attempt transport guard around the UNCHANGED accepted
  // publisher: an in-visit edit/invalidation must prevent any NEW request
  // (further uploads / finalize) even if a request already reached the wire
  // or the transport ignores AbortSignal per call. The already-issued draft
  // may complete; nothing after it starts once the visit is no longer current.
  const guardedTransport = {
    request: async (input: Parameters<ApiTransport['request']>[0]) => {
      if (signal.aborted || !visitCurrent(visit, ports)) throw new AuthError('CANCELLED')
      if (input.path.endsWith('/finalize')) hold.finalizeTried = true
      return ports.transport.request(input)
    },
    requestBytes: async (input: Parameters<ByteTransport['requestBytes']>[0]) => {
      if (signal.aborted || !visitCurrent(visit, ports)) throw new AuthError('CANCELLED')
      return ports.transport.requestBytes(input)
    },
    uploadBytes: async (input: Parameters<UploadTransport['uploadBytes']>[0]) => {
      if (signal.aborted || !visitCurrent(visit, ports)) throw new AuthError('CANCELLED')
      return ports.transport.uploadBytes(input)
    },
  }
  const resume = hold.published
  hold.published = true
  try {
    const published = await publish({
      capsule: sealed,
      session: ports.session,
      idempotencyKey,
      transport: guardedTransport,
      signal,
      ...(resume ? { resume } : {}),
    })
    if (!visitCurrent(visit, ports)) return { kind: 'stale' }
    return { kind: 'sent', readyAt: published.readyAt, locator: published.locator }
  } catch (error) {
    if (!visitCurrent(visit, ports)) return { kind: 'stale' }
    if (error instanceof PublishCapsuleError) {
      if (!signal.aborted && error.stage === 'finalize' && error.status === 409 && error.accessFailure === 'limit') return { kind: 'access-denied' }
      if (!signal.aborted && error.stage === 'finalize' && error.status === 503 && error.accessFailure === 'unavailable') return { kind: 'access-unavailable' }
      // Pre-request preflight refusals prove nothing left the device.
      if (error.stage === 'preflight') {
        return { kind: 'refused', stage: 'preflight', code: error.code ?? error.category }
      }
      // The server explicitly rejected draft creation before any capsule
      // existed: a received problem response at the draft stage.
      if (error.stage === 'draft' && error.status !== undefined &&
          error.category !== 'transport' && error.category !== 'cancelled') {
        const refused: SendOutcome = { kind: 'refused', stage: 'draft', code: error.code ?? error.category }
        // Busy again after a lost finalize: that finalize may still have worked.
        return hold.finalizeTried && sendRetryable(refused) ? { kind: 'unknown', stage: 'finalize', code: refused.code } : refused
      }
      // Upload/finalize trouble, lost finalize, mid-flight cancel, or a
      // transport failure: the result cannot prove absence of server effects.
      return { kind: 'unknown', stage: hold.finalizeTried ? 'finalize' : error.stage, code: error.code ?? error.category }
    }
    return { kind: 'unknown', stage: 'publish', code: 'unknown' }
  }
}

/** Per-visit gate: one postcard per Create visit, sent again only through `retry`. */
export type SendPhase = 'idle' | 'working' | 'terminal'

export class SendAttemptController {
  #phase: SendPhase = 'idle'
  #abort: AbortController | null = null
  #visit: SendVisit | null = null
  #outcome: SendOutcome | null = null
  readonly #hold = newSendHold()

  constructor(
    private readonly portsProvider: () => SendPortsFull,
    private readonly isMounted: () => boolean,
    private readonly onPhase: (phase: SendPhase) => void,
  ) {}

  get phase(): SendPhase {
    return this.#phase
  }

  /** Double-click / terminal re-entry guard. The visit snapshot is taken
   * synchronously at THIS click, never earlier. Returns false when refused. */
  begin(visit: Omit<SendVisit, 'mounted'>): boolean {
    if (this.#phase !== 'idle') return false
    this.#visit = { ...visit, mounted: this.isMounted() }
    this.#phase = 'working'
    this.onPhase('working')
    this.#abort = new AbortController()
    return true
  }

  /** Continues the same postcard after a failure that may pass. Refused while
   * working (double tap), after success and after a definite refusal. */
  retry(): boolean {
    if (this.#phase !== 'terminal' || !sendRetryable(this.#outcome)) return false
    this.#phase = 'working'
    this.onPhase('working')
    this.#abort = new AbortController()
    return true
  }

  abort(): void {
    this.#abort?.abort()
  }

  /** Invalidate on external visit death while working (best-effort abort). */
  invalidate(): void {
    if (this.#phase === 'working') this.abort()
  }

  async run(): Promise<SendOutcome> {
    const signal = this.#abort?.signal ?? new AbortController().signal
    const visit: SendVisit = { ...(this.#visit ?? { mounted: false } as SendVisit), mounted: this.isMounted() }
    const outcome = await runSendAttempt(visit, this.portsProvider(), signal, this.#hold)
    this.#outcome = outcome
    this.#phase = 'terminal'
    this.onPhase('terminal')
    return outcome
  }
}

function sameBackStamp(a: PostcardBackStamp | null, b: PostcardBackStamp | null): boolean {
  if (backStampEmpty(a) && backStampEmpty(b)) return true
  return a !== null && b !== null && a.cityId === b.cityId && a.place === b.place && a.dateIso === b.dateIso && a.variant === b.variant
}
