import type { DeviceKeys, KeyCapabilities } from '../crypto/keyOwner'
import { deviceCapabilities } from '../crypto/keyOwner'
import type { MemoryKeys } from '../auth/memoryKeys'
import type { ApiTransport } from '../auth/http'
import type { SecretSession, SessionStore } from './session'

/**
 * Keeps this device signed in, like the Android app: the token pair and the
 * account's non-extractable keys live in IndexedDB until sign-out. Key bytes
 * never become readable; the browser only lets this origin use them.
 */
interface Saved {
  accountId: string
  bundleId: string
  handle: string | null
  secrets: SecretSession
  keys: DeviceKeys
}

const DB = 'remanence-device'
const STORE = 'session'
const KEY = 'current'
/** Refresh this long before the access token runs out. */
const AHEAD_MS = 60_000

export interface DeviceSessionPort {
  load(): Promise<Saved | null>
  save(value: Saved): Promise<void>
  clear(): Promise<void>
}

export function indexedDbSession(factory: IDBFactory = indexedDB): DeviceSessionPort {
  const open = () => new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(DB, 1)
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open()
    try {
      return await new Promise<T>((resolve, reject) => {
        const request = work(db.transaction(STORE, mode).objectStore(STORE))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    } finally { db.close() }
  }
  return {
    load: async () => (await run<Saved | undefined>('readonly', (store) => store.get(KEY) as IDBRequest<Saved | undefined>)) ?? null,
    save: async (value) => { await run('readwrite', (store) => store.put(value, KEY)) },
    clear: async () => { await run('readwrite', (store) => store.delete(KEY)) },
  }
}

/**
 * True when this device holds a saved, unexpired sign-in. Local only (no
 * network), so the landing gate can tell a returning signed-in browser from a
 * cold visitor before any landing code is fetched, even offline.
 */
export async function hasSavedDeviceSession(port?: DeviceSessionPort, now: () => number = Date.now): Promise<boolean> {
  try {
    const saved = await (port ?? indexedDbSession()).load()
    return saved !== null && Date.parse(saved.secrets.refreshExpiresAt) > now()
  } catch { return false }
}

interface RefreshReply {
  access_token: string
  refresh_token: string
  access_expires_at: string
  refresh_expires_at: string
}

function readRefresh(body: unknown): SecretSession | null {
  const reply = body as Partial<RefreshReply> | null
  if (!reply || typeof reply.access_token !== 'string' || typeof reply.refresh_token !== 'string' ||
      typeof reply.access_expires_at !== 'string' || typeof reply.refresh_expires_at !== 'string') return null
  return { accessToken: reply.access_token, refreshToken: reply.refresh_token,
    accessExpiresAt: reply.access_expires_at, refreshExpiresAt: reply.refresh_expires_at }
}

const REFRESH_LOCK = 'remanence-auth-refresh'

async function withRefreshLock<T>(work: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined
  if (locks && typeof locks.request === 'function') {
    return locks.request(REFRESH_LOCK, work)
  }
  return work()
}

/**
 * Restores a saved visit, keeps its access token fresh and mirrors every
 * change to the device store. Returns a stop function.
 */
export async function keepDeviceSession(store: SessionStore, keys: MemoryKeys, transport: ApiTransport,
  port: DeviceSessionPort = indexedDbSession(), now: () => number = Date.now): Promise<() => void> {
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  let ioChain: Promise<void> = Promise.resolve()

  function enqueueIo(op: () => Promise<void>): Promise<void> {
    ioChain = ioChain.then(op).catch(() => undefined)
    return ioChain
  }

  async function refresh(refreshToken: string): Promise<SecretSession | 'rejected' | null> {
    try {
      const reply = await transport.request({ path: '/v1/auth/refresh', method: 'POST', body: { refresh_token: refreshToken } })
      if (reply.status === 200) return readRefresh(reply.body)
      return reply.status === 401 || reply.status === 400 || reply.status === 409 ? 'rejected' : null
    } catch { return null }
  }

  function schedule() {
    if (timer) clearTimeout(timer)
    timer = null
    const view = store.getSnapshot()
    const secrets = store.secretsFor(view.generation)
    if (stopped || !secrets) return
    const exp = Date.parse(secrets.accessExpiresAt)
    const wait = Number.isFinite(exp) ? Math.max(5_000, exp - now() - AHEAD_MS) : AHEAD_MS
    timer = setTimeout(() => { void renew(view.generation, secrets.refreshToken) }, wait)
  }

  async function renew(generation: number, refreshToken: string) {
    const result = await withRefreshLock(async (): Promise<SecretSession | 'rejected' | null> => {
      if (stopped || store.getSnapshot().generation !== generation) return null
      // Another tab may already have rotated this refresh token while we waited for the lock.
      let latest: Saved | null = null
      let tokenToUse = refreshToken
      try {
        latest = await port.load()
        if (
          latest
          && latest.accountId === store.getSnapshot().accountId
          && latest.secrets.refreshToken !== refreshToken
        ) {
          if (Date.parse(latest.secrets.accessExpiresAt) - now() > AHEAD_MS) {
            return latest.secrets
          }
          tokenToUse = latest.secrets.refreshToken
        }
      } catch { /* fall through to server refresh */ }
      const next = await refresh(tokenToUse)
      // Persist rotated tokens BEFORE releasing the cross-tab lock so a waiting tab
      // immediately observes the new refreshToken and never triggers reuse revocation.
      if (next && next !== 'rejected') {
        const view = store.getSnapshot()
        const caps = keys.capabilities(view)
        const deviceKeys = caps?.deviceKeys?.() ?? latest?.keys ?? held
        if (deviceKeys && view.accountId !== null && view.bundleId !== null) {
          const value: Saved = {
            accountId: view.accountId,
            bundleId: view.bundleId,
            handle: view.handle,
            secrets: { ...next },
            keys: deviceKeys,
          }
          await enqueueIo(() => port.save(value))
          last = `${view.accountId}:${view.bundleId}:${view.handle}:${next.refreshToken}`
        } else if (latest) {
          await enqueueIo(() => port.save({ ...latest, secrets: { ...next } }))
        }
      } else if (next === 'rejected') {
        await enqueueIo(() => port.clear())
      }
      return next
    })
    if (stopped || store.getSnapshot().generation !== generation) return
    if (result === 'rejected') { store.signOut(); return }
    if (result === null) { timer = setTimeout(() => { void renew(generation, refreshToken) }, 30_000); return }
    store.rotate(generation, result)
  }

  // The keys this device holds for its signed-in account, if any.
  let held: DeviceKeys | null = null
  const reopen = () => {
    const view = store.getSnapshot()
    if (!held || view.phase !== 'authenticated' || view.accountId !== held.accountId || view.bundleId !== held.bundleId) return
    store.unlock()
    keys.hold(store.getSnapshot(), deviceCapabilities(held))
  }

  // Restore before anything else can sign in.
  try {
    const saved = await port.load()
    if (saved && Date.parse(saved.secrets.refreshExpiresAt) > now()) {
      const fresh = Date.parse(saved.secrets.accessExpiresAt) - now() > AHEAD_MS
        ? saved.secrets
        : await withRefreshLock(async () => {
          const recheck = await port.load().catch(() => null)
          let tokenToUse = saved.secrets.refreshToken
          if (recheck && recheck.secrets.refreshToken !== saved.secrets.refreshToken) {
            if (Date.parse(recheck.secrets.accessExpiresAt) - now() > AHEAD_MS) {
              return recheck.secrets
            }
            tokenToUse = recheck.secrets.refreshToken
          }
          const next = await refresh(tokenToUse)
          if (next && next !== 'rejected') {
            await enqueueIo(() => port.save({ ...(recheck ?? saved), secrets: { ...next } }))
          } else if (next === 'rejected') {
            await enqueueIo(() => port.clear())
          }
          return next
        })
      if (fresh && fresh !== 'rejected' && store.getSnapshot().phase === 'signed-out') {
        held = saved.keys
        store.signIn({ accountId: saved.accountId, bundleId: saved.bundleId, handle: saved.handle, ...fresh })
        reopen()
      } else if (fresh === 'rejected') await port.clear()
    } else if (saved) await port.clear()
  } catch { /* A blocked or broken store only means signing in again. */ }

  let last: string | null = null
  let initialized = false
  const mirror = () => {
    const view = store.getSnapshot()
    const secrets = store.secretsFor(view.generation)
    const caps: KeyCapabilities | null = keys.capabilities(view)
    if (view.phase === 'signed-out' || !secrets) {
      held = null
      // Do not wipe a saved session during initial startup if restore deferred on offline,
      // but always clear on any subsequent transition to signed-out (explicit sign-out or rejection).
      if (initialized || last !== null) {
        last = null
        enqueueIo(() => port.clear())
      }
      if (timer) clearTimeout(timer)
      timer = null
      return
    }
    // Explicit lock drops held keys and does NOT auto-reopen; closing a postcard
    // uses store.closePresentation() which stays in keys-unlocked directly.
    if (view.phase === 'authenticated') {
      held = null
      schedule()
      return
    }
    if (!caps?.deviceKeys || view.accountId === null || view.bundleId === null) { schedule(); return }
    const stamp = `${view.accountId}:${view.bundleId}:${view.handle}:${secrets.refreshToken}`
    if (stamp !== last) {
      last = stamp
      held = caps.deviceKeys()
      const value: Saved = { accountId: view.accountId, bundleId: view.bundleId, handle: view.handle, secrets: { ...secrets }, keys: held }
      enqueueIo(() => port.save(value))
    }
    schedule()
  }
  const onWake = () => {
    if (stopped) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    const view = store.getSnapshot()
    const secrets = store.secretsFor(view.generation)
    if (!secrets) return
    const exp = Date.parse(secrets.accessExpiresAt)
    if (Number.isFinite(exp) && exp - now() <= AHEAD_MS) {
      void renew(view.generation, secrets.refreshToken)
    } else {
      schedule()
    }
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onWake)
  if (typeof window !== 'undefined') window.addEventListener('online', onWake)
  const unsubscribe = store.subscribe(mirror)
  const unsubscribeKeys = keys.subscribe(mirror)
  mirror()
  initialized = true
  return () => {
    stopped = true
    unsubscribe()
    unsubscribeKeys()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onWake)
    if (typeof window !== 'undefined') window.removeEventListener('online', onWake)
    if (timer) clearTimeout(timer)
  }
}
