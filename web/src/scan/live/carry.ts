/**
 * The person's photographed card on its way from the scanner to the opening:
 * its picture and where it is on the screen right now. One card at a time,
 * page memory only; its picture is revoked once it has turned over.
 */
export interface CarriedCard {
  readonly url: string
  /** Screen pixels, read at the moment of the handoff; null when it is no longer shown. */
  readonly rect: () => { left: number; top: number; width: number; height: number } | null
}

let carried: CarriedCard | null = null

/** Takes over the picture: from here on only this module revokes it. */
export function carryCard(card: CarriedCard): void {
  if (carried !== null && carried.url !== card.url) URL.revokeObjectURL(carried.url)
  carried = card
}

export function carriedCard(): CarriedCard | null {
  return carried
}

/** Clears `card`, or whatever is carried; a card carried since then stays. */
export function dropCarried(card: CarriedCard | null = carried): void {
  if (card === null || carried !== card) return
  URL.revokeObjectURL(card.url)
  carried = null
}

/** How far the opening card still is from its place `ms` into the reveal: 1 where the scan left it, 0 at rest. */
export const CARRY_MS = 320
export interface CarryOffset { dx: number; dy: number; scaleX: number; scaleY: number }

/** The transform that puts the resting `card` exactly over `from`, fading to none; both in screen pixels. */
export function carryOffset(from: { left: number; top: number; width: number; height: number }, card: { left: number; top: number; width: number; height: number }, ms: number): CarryOffset {
  const t = Math.min(1, Math.max(0, ms / CARRY_MS))
  const left = (1 - t) ** 3
  return {
    dx: (from.left + from.width / 2 - card.left - card.width / 2) * left,
    dy: (from.top + from.height / 2 - card.top - card.height / 2) * left,
    scaleX: 1 + (from.width / card.width - 1) * left,
    scaleY: 1 + (from.height / card.height - 1) * left,
  }
}
