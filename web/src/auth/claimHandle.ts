import type { SessionStore } from '../session/session'
import { AuthError } from './errors'
import { normalizeHandle } from './handle'
import type { ApiResult, ApiTransport } from './http'
import { unreachedStatus } from './reach'

/**
 * The account's one handle. The server decides: it takes a first choice once
 * and refuses any other later. A handle picked on another device meanwhile
 * is simply this account's handle, so it is adopted here instead of refused.
 */
function signedIn(session: SessionStore) {
  const view = session.getSnapshot()
  const token = session.secretsFor(view.generation)?.accessToken
  if (view.accountId === null || !token) throw new AuthError('STALE')
  return { accountId: view.accountId, token }
}

function field(result: ApiResult, name: string): unknown {
  const body = result.body
  return body !== null && typeof body === 'object' ? (body as Record<string, unknown>)[name] : undefined
}

function adopt(session: SessionStore, accountId: string, handle: string): string {
  if (session.getSnapshot().accountId !== accountId) throw new AuthError('STALE')
  session.adoptHandle(accountId, handle)
  return handle
}

/** The handle this account already has, or null while none is picked. */
export async function readHandle(session: SessionStore, transport: ApiTransport, signal?: AbortSignal): Promise<string | null> {
  const { accountId, token } = signedIn(session)
  const reply = await transport.request({ path: '/v1/me', method: 'GET', token, signal })
  if (signal?.aborted) throw new AuthError('CANCELLED')
  if (reply.status !== 200) throw new AuthError('TRANSPORT_FAILED')
  const handle = field(reply, 'handle')
  if (handle === null) return null
  if (field(reply, 'user_id') !== accountId || typeof handle !== 'string') throw new AuthError('WRONG_ACCOUNT')
  return adopt(session, accountId, normalizeHandle(handle))
}

export async function claimHandle(session: SessionStore, transport: ApiTransport, raw: string, signal?: AbortSignal): Promise<string> {
  const handle = normalizeHandle(raw.trim())
  const { accountId, token } = signedIn(session)
  const reply = await transport.request({ path: '/v2/me/handle', method: 'POST', token, body: { handle }, signal })
  if (signal?.aborted) throw new AuthError('CANCELLED')
  if (reply.status === 200) {
    if (field(reply, 'user_id') !== accountId || field(reply, 'handle') !== handle) throw new AuthError('WRONG_ACCOUNT')
    return adopt(session, accountId, handle)
  }
  const code = field(reply, 'code')
  if (reply.status === 409 && code === 'HANDLE_IMMUTABLE') {
    const existing = await readHandle(session, transport, signal)
    if (existing !== null) return existing
  }
  if (reply.status === 409) throw new AuthError('HANDLE_TAKEN')
  if (reply.status === 422) throw new AuthError('HANDLE_INVALID')
  throw new AuthError(unreachedStatus(reply.status) || reply.status === 429 ? 'TRANSPORT_FAILED' : 'STALE')
}
