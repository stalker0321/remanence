import { concat } from '../protocol/bytes'
import { ProtocolError } from '../protocol/errors'
import { protoBytes, protoVarint, readMessage } from '../protocol/proto'

/**
 * The postage on the white back of the card: where and when the sender says it
 * comes from, and which of the city's stamps they tapped to. ContentManifest
 * field 11 (`PostcardBackStamp`), v2 only, inside the authenticated manifest
 * like the letter. Android `PostcardBackStamp` is the same record.
 *
 * Nothing is written when nothing was chosen, so a manifest without a stamp is
 * byte-for-byte the manifest older builds wrote. The back then shows a neutral
 * stamp, the sender and the large quiet Remanence mark.
 *
 *   message PostcardBackStamp {
 *     optional string city_id = 1;  // curated city slug, e.g. "rome"
 *     optional string place = 2;    // free place label, 1..48 characters
 *     optional string date_iso = 3; // YYYY-MM-DD
 *     uint32 variant = 4;           // 0..3, omitted when 0
 *   }
 */
export interface PostcardBackStamp {
  cityId: string | null
  place: string | null
  dateIso: string | null
  variant: number
}

export const BACK_STAMP_FIELD = 11
export const PLACE_MAX_CHARS = 48
export const STAMP_VARIANTS = 4

const CITY_ID = /^[a-z][a-z0-9-]{1,31}$/
const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/
// Control characters and line breaks never belong in a one-line place.
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/

export const EMPTY_BACK_STAMP: PostcardBackStamp = { cityId: null, place: null, dateIso: null, variant: 0 }

export function backStampEmpty(stamp: PostcardBackStamp | null | undefined): boolean {
  return !stamp || (stamp.cityId === null && stamp.place === null && stamp.dateIso === null && stamp.variant === 0)
}

export function dateIsoValid(value: string): boolean {
  const match = DATE_ISO.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1) return false
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return day <= days
}

export function placeValid(value: string): boolean {
  const length = [...value].length
  return value.trim() === value && length >= 1 && length <= PLACE_MAX_CHARS && !CONTROL.test(value)
}

export function backStampValid(stamp: PostcardBackStamp): boolean {
  if (stamp.cityId !== null && !CITY_ID.test(stamp.cityId)) return false
  if (stamp.place !== null && !placeValid(stamp.place)) return false
  if (stamp.dateIso !== null && !dateIsoValid(stamp.dateIso)) return false
  return Number.isInteger(stamp.variant) && stamp.variant >= 0 && stamp.variant < STAMP_VARIANTS
}

/** The field-11 payload, or null when the sender chose nothing (zero bytes on the wire). */
export function encodeBackStamp(stamp: PostcardBackStamp | null | undefined): Uint8Array | null {
  if (!stamp || backStampEmpty(stamp)) return null
  if (!backStampValid(stamp)) throw new ProtocolError('INVALID_ENCODING')
  const text = new TextEncoder()
  const parts: Uint8Array[] = []
  if (stamp.cityId !== null) parts.push(protoBytes(1, text.encode(stamp.cityId)))
  if (stamp.place !== null) parts.push(protoBytes(2, text.encode(stamp.place)))
  if (stamp.dateIso !== null) parts.push(protoBytes(3, text.encode(stamp.dateIso)))
  if (stamp.variant !== 0) parts.push(protoVarint(4, stamp.variant))
  return concat(parts)
}

/** Field 11 of the manifest root, framed; empty when there is no stamp. */
export function backStampField(stamp: PostcardBackStamp | null | undefined): Uint8Array {
  const payload = encodeBackStamp(stamp)
  return payload === null ? new Uint8Array(0) : protoBytes(BACK_STAMP_FIELD, payload)
}

/** Strict: unknown or repeated fields, bad text or values out of bounds refuse the card. */
export function parseBackStamp(bytes: Uint8Array): PostcardBackStamp {
  const fields = readMessage(bytes, [1, 2, 3, 4])
  const text = (field: number): string | null => {
    const value = fields.get(field)
    if (value === undefined) return null
    if (!(value instanceof Uint8Array)) throw new ProtocolError('INVALID_PROTO')
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(value)
    } catch {
      throw new ProtocolError('INVALID_ENCODING')
    }
  }
  const variantValue = fields.get(4)
  if (variantValue !== undefined && typeof variantValue !== 'number') throw new ProtocolError('INVALID_PROTO')
  const stamp: PostcardBackStamp = {
    cityId: text(1),
    place: text(2),
    dateIso: text(3),
    variant: variantValue ?? 0,
  }
  // A present but empty message is not a stamp anyone wrote.
  if (backStampEmpty(stamp) || !backStampValid(stamp)) throw new ProtocolError('INVALID_ENCODING')
  return stamp
}

/** Today in the sender's own calendar, as the postmark writes it. */
export function todayIso(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** `2026-06-13` → `13.06.2026`, as the postmark and the place line print it. */
export function postmarkDate(dateIso: string | null): string {
  if (dateIso === null) return ''
  const match = DATE_ISO.exec(dateIso)
  return match ? `${match[3]}.${match[2]}.${match[1]}` : ''
}
