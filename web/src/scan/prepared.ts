import type { ApiTransport, ByteTransport } from '../auth/http'
import type { MemoryKeys } from '../auth/memoryKeys'
import type { SessionStore } from '../session/session'
import { fetchCompleteIncoming, wipeIncomingCatalog } from '../sync/incomingAll'
import { fetchPendingIncoming } from '../sync/pendingIncoming'
import type { IncomingCatalog } from '../sync/incoming'
import type { RecognitionIndex } from './recognitionIndex'
import type { ServicePin } from '../gift/claim'

/** Received postcards ready to be matched against. Whoever takes it disposes of it. */
export interface PreparedScan {
  /** Every received postcard, whether or not its picture could be read. */
  readonly catalog: IncomingCatalog
  /** Null when nothing was received. */
  readonly index: RecognitionIndex | null
  /** Some first gifts could not be asked for. */
  readonly unreached: boolean
  readonly at: number
  readonly disposed: boolean
  dispose(): void
}

/** An older list is asked for again: a postcard may have arrived meanwhile. */
export const PREPARED_MAX_AGE_MS = 60_000

export interface PrepareScanDeps {
  readonly store: SessionStore
  readonly keys: MemoryKeys
  readonly transport: ApiTransport & ByteTransport
  readonly pendingServicePin?: ServicePin
  readonly signal: AbortSignal
}

/**
 * Lists the received postcards and builds their transient recognition index
 * (T353, T328, ADR-020). It is the same work whether it runs while the person
 * aims or after the shutter. Aborting `signal` later still wipes the index.
 */
export async function prepareScan({ store, keys, transport, pendingServicePin, signal }: PrepareScanDeps): Promise<PreparedScan> {
  const stopped = () => { if (signal.aborted) throw new DOMException('Aborted', 'AbortError') }
  const at = Date.now()
  let unreached = false
  // T353: exhaust the ordered server pages, then present ONE complete
  // catalog to the unchanged index/engine/grant flow.
  const catalog = await fetchCompleteIncoming(store, transport, signal)
  let index: RecognitionIndex | null = null
  try {
    stopped()
    const current = store.getSnapshot()
    if (pendingServicePin && current.accountId && current.bundleId && store.secretsFor(current.generation)) {
      // ADR-020: claimed first gifts join the same catalog and the same scan.
      const pendingItems = await fetchPendingIncoming(
        transport,
        () => store.secretsFor(store.getSnapshot().generation)?.accessToken ?? '',
        {
          accountId: current.accountId,
          bundleId: current.bundleId,
          encryptionPublicKeyset: keys.capabilities(current)?.encryptionPublicKeyset,
        },
        pendingServicePin,
        signal,
        () => { unreached = true },
      )
      const known = new Set(catalog.items.map((item) => item.capsuleId))
      for (const item of pendingItems) {
        if (known.has(item.capsuleId)) continue
        known.add(item.capsuleId)
        catalog.items.push(item)
      }
    }
    stopped()
    if (catalog.items.length > 0) {
      const { buildRecognitionIndex } = await import('./recognitionIndex')
      index = await buildRecognitionIndex({ session: store, keys, transport, catalog, signal })
      stopped()
    }
  } catch (error) {
    index?.dispose()
    wipeIncomingCatalog(catalog.items)
    throw error
  }
  let disposed = false
  const owned = index
  return {
    catalog, index, unreached, at,
    get disposed() { return disposed || (owned?.disposed ?? false) },
    dispose() {
      if (disposed) return
      disposed = true
      if (owned) {
        void import('./recognitionEngine').then(({ forgetReferences }) => forgetReferences(owned)).catch(() => undefined)
        owned.dispose()
      }
      wipeIncomingCatalog(catalog.items)
    },
  }
}

/** The part of a prepared catalog that has a readable picture, as the engine wants it: ids match the index exactly. */
export function scannableCatalog(prepared: PreparedScan): IncomingCatalog {
  if (prepared.index === null || prepared.index.skipped === 0) return prepared.catalog
  const indexed = new Set(prepared.index.entries().map((entry) => entry.capsuleId))
  return { ...prepared.catalog, items: prepared.catalog.items.filter((item) => indexed.has(item.capsuleId)) }
}
