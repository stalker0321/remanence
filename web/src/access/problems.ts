import { isCanonicalUuid } from '../protocol/uuid'

const exact = (row: Record<string, unknown>, keys: string[]) => Object.keys(row).length === keys.length && keys.every((key) => Object.hasOwn(row, key))
const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0
  && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value)

/** Recognize only a received, coherent "sending is temporarily unavailable"
 * problem envelope. Never renders server strings or authorizes a retry. */
export function sendAccessUnavailable(status: number, body: unknown): boolean {
  if (status !== 503 || !body || typeof body !== 'object' || Array.isArray(body)) return false
  const row = body as Record<string, unknown>
  if (row.code !== 'SEND_ACCESS_UNAVAILABLE' || row.status !== status) return false
  if (exact(row, ['type', 'title', 'status', 'code'])) return row.type === 'about:blank' && row.title === row.code
  return exact(row, ['type', 'title', 'status', 'code', 'detail', 'request_id', 'retryable'])
    && text(row.type, 256) && text(row.title, 256) && text(row.detail, 1024)
    && typeof row.request_id === 'string' && isCanonicalUuid(row.request_id) && row.retryable === true
}
